import crypto from 'node:crypto';
import { getAsyncDb } from '../db/dbAdapter.js';
import { getCareerProfile } from './profileService.js';
import { collectUserSkillSet } from './jobService.js';
import { listResumeVersions } from './resumeImprovementService.js';
import { listLearningRoadmaps } from './roadmapService.js';
import { listAssessmentAttempts } from './assessmentService.js';
import { listInterviewQuestions, listMockInterviews } from './interviewService.js';
import { searchDiscoveredJobs } from './jobDiscoveryService.js';
import { invalidateCareerSnapshotAsync } from './snapshotInvalidation.js';

export type AnalyticsPeriod = '7d' | '30d' | '90d' | 'all' | 'custom';

function resolvePeriodBounds(period: AnalyticsPeriod, startDate?: string, endDate?: string) {
  const now = new Date();
  let startMs = 0;
  let endMs = now.getTime() + 86400000;

  if (period === '7d') startMs = now.getTime() - 7 * 86400000;
  else if (period === '30d') startMs = now.getTime() - 30 * 86400000;
  else if (period === '90d') startMs = now.getTime() - 90 * 86400000;
  else if (period === 'custom') {
    if (startDate) startMs = new Date(startDate).getTime();
    if (endDate) endMs = new Date(endDate).getTime() + 86400000;
  }

  return { startMs, endMs };
}

function inRange(iso: string | null | undefined, startMs: number, endMs: number): boolean {
  if (!iso) return true;
  const t = new Date(iso).getTime();
  return t >= startMs && t <= endMs;
}

export async function recordApplicationOutcome(
  userId: string,
  input: {
    targetJobId: string;
    outcome: 'assessment' | 'interview' | 'offer_received' | 'rejected' | 'withdrawn';
    rejectionReason?: string;
    interviewFeedback?: string;
    responseDays?: number | null;
  }
) {
  const db = getAsyncDb();
  const job = await db.get<{ id: string; status: string }>(
    'SELECT id, status FROM target_jobs WHERE id = ? AND user_id = ?',
    input.targetJobId,
    userId
  );
  if (!job) return null;

  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  await db.transaction(async (tx) => {
    await tx.run(
      `INSERT INTO application_outcomes (id, user_id, target_job_id, outcome, rejection_reason, interview_feedback, response_days, recorded_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      userId,
      input.targetJobId,
      input.outcome,
      (input.rejectionReason ?? '').trim(),
      (input.interviewFeedback ?? '').trim(),
      input.responseDays ?? null,
      now
    );

    if (job.status !== input.outcome) {
      await tx.run(
        'UPDATE target_jobs SET status = ?, updated_at = ? WHERE id = ? AND user_id = ?',
        input.outcome,
        now,
        input.targetJobId,
        userId
      );
      await tx.run(
        `INSERT INTO application_status_history (id, user_id, target_job_id, from_status, to_status, changed_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        crypto.randomUUID(),
        userId,
        input.targetJobId,
        job.status,
        input.outcome,
        now
      );
    }
  });

  await invalidateCareerSnapshotAsync(userId, 'application_outcome_recorded');
  return { id, ...input, recordedAt: now };
}

export async function getComprehensiveCareerAnalytics(
  userId: string,
  period: AnalyticsPeriod = '30d',
  startDate?: string,
  endDate?: string
) {
  const db = getAsyncDb();
  const { startMs, endMs } = resolvePeriodBounds(period, startDate, endDate);
  const profile = await getCareerProfile(userId);
  const userSkills = collectUserSkillSet(profile);

  const allTargetJobs = await db.all<Record<string, unknown>>(
    'SELECT * FROM target_jobs WHERE user_id = ? ORDER BY updated_at DESC',
    userId
  );

  const periodJobs = allTargetJobs.filter((j) => inRange(String(j.created_at), startMs, endMs));

  const statusHistory = await db.all<Record<string, unknown>>(
    'SELECT * FROM application_status_history WHERE user_id = ? ORDER BY changed_at ASC',
    userId
  );

  const outcomes = await db.all<Record<string, unknown>>(
    'SELECT * FROM application_outcomes WHERE user_id = ? ORDER BY recorded_at DESC',
    userId
  );

  const activityRows = await db.all<{ action: string; created_at: string }>(
    'SELECT action, created_at FROM job_activity_log WHERE user_id = ?',
    userId
  );

  const periodActivity = activityRows.filter((a) => inRange(a.created_at, startMs, endMs));
  const { jobs: discoveredJobs } = await searchDiscoveredJobs({ limit: 500, includeExpired: true });

  const roadmaps = await listLearningRoadmaps(userId);
  const assessments = (await listAssessmentAttempts(userId)).filter((a) =>
    inRange(a.createdAt, startMs, endMs)
  );
  const mocks = (await listMockInterviews(userId)).filter((m) => inRange(m.createdAt, startMs, endMs));
  const interviewQuestions = await listInterviewQuestions(userId);
  const resumeVersions = await listResumeVersions(userId);

  // 1. Career Overview counts
  const jobsDiscovered = discoveredJobs.length;
  const jobsViewed = periodActivity.filter((a) => a.action === 'viewed').length;
  const jobsSaved = periodJobs.length;

  const APPLIED_STATUSES = new Set([
    'applied',
    'assessment',
    'interview',
    'interviewing',
    'offer',
    'offer_received',
    'rejected',
  ]);
  const ACTIVE_STATUSES = new Set([
    'saved',
    'planning_to_apply',
    'preparing',
    'applied',
    'assessment',
    'interview',
    'interviewing',
  ]);

  const statusCounts: Record<string, number> = {};
  const byRole: Record<string, number> = {};
  const byLocation: Record<string, number> = {};
  const byCompany: Record<string, number> = {};

  for (const j of periodJobs) {
    const st = String(j.status);
    statusCounts[st] = (statusCounts[st] ?? 0) + 1;
    const role = String(j.title || 'Unspecified');
    byRole[role] = (byRole[role] ?? 0) + 1;
    const loc = String(j.location || 'Unspecified');
    byLocation[loc] = (byLocation[loc] ?? 0) + 1;
    const comp = String(j.company || 'Unspecified');
    byCompany[comp] = (byCompany[comp] ?? 0) + 1;
  }

  const submittedApps = periodJobs.filter((j) => APPLIED_STATUSES.has(String(j.status)));
  const withdrawnApps = periodJobs.filter((j) => String(j.status) === 'withdrawn');
  const activeApps = periodJobs.filter((j) => ACTIVE_STATUSES.has(String(j.status)));
  const offersCount =
    (statusCounts['offer'] ?? 0) + (statusCounts['offer_received'] ?? 0);
  const interviewsCount =
    (statusCounts['interview'] ?? 0) + (statusCounts['interviewing'] ?? 0);
  const assessmentsStageCount = statusCounts['assessment'] ?? 0;
  const rejectedCount = statusCounts['rejected'] ?? 0;

  const learningCompleted = roadmaps.reduce(
    (sum, r) => sum + r.weeks.flatMap((w) => w.tasks).filter((t) => t.completed).length,
    0
  );
  const avgRoadmapProgress =
    roadmaps.length > 0
      ? Math.round(roadmaps.reduce((s, r) => s + r.progressPercentage, 0) / roadmaps.length)
      : 0;

  const avgAssessmentAccuracy =
    assessments.length > 0
      ? Math.round(assessments.reduce((s, a) => s + a.accuracy, 0) / assessments.length)
      : null;

  const completedMocks = mocks.filter((m) => m.status === 'completed');
  const avgMockScore =
    completedMocks.length > 0
      ? Math.round(
          completedMocks.reduce((s, m) => s + (m.summary?.averageScore ?? 0), 0) /
            completedMocks.length
        )
      : null;

  // 2. Application Funnel Intelligence (Feature B)
  // Exclude withdrawn applications from conversion denominators; explain every denominator!
  const jobIdsReachedStage = (stages: string[]) => {
    const ids = new Set<string>();
    for (const h of statusHistory) {
      if (stages.includes(String(h.to_status))) {
        ids.add(String(h.target_job_id));
      }
    }
    for (const j of periodJobs) {
      if (stages.includes(String(j.status))) {
        ids.add(String(j.id));
      }
    }
    return ids.size;
  };

  const funnelSubmittedDenominator = submittedApps.length; // excludes withdrawn
  const reachedAssessment = jobIdsReachedStage(['assessment', 'interview', 'interviewing', 'offer', 'offer_received']);
  const reachedInterview = jobIdsReachedStage(['interview', 'interviewing', 'offer', 'offer_received']);
  const reachedOffer = jobIdsReachedStage(['offer', 'offer_received']);

  const pct = (num: number, den: number) => (den > 0 ? Math.round((num / den) * 100) : null);

  const funnel = {
    stages: {
      saved: statusCounts['saved'] ?? 0,
      planningToApply: (statusCounts['planning_to_apply'] ?? 0) + (statusCounts['preparing'] ?? 0),
      applied: funnelSubmittedDenominator,
      assessment: reachedAssessment,
      interview: reachedInterview,
      offerReceived: reachedOffer,
      rejected: rejectedCount,
      withdrawn: withdrawnApps.length,
    },
    conversions: {
      applicationToAssessmentPct: pct(reachedAssessment, funnelSubmittedDenominator),
      applicationToAssessmentNote: `Denominator: ${funnelSubmittedDenominator} submitted application(s) (withdrawn applications excluded).`,
      assessmentToInterviewPct: pct(reachedInterview, reachedAssessment),
      assessmentToInterviewNote: `Denominator: ${reachedAssessment} application(s) reaching Assessment.`,
      interviewToOfferPct: pct(reachedOffer, reachedInterview),
      interviewToOfferNote: `Denominator: ${reachedInterview} application(s) reaching Interview.`,
      overallApplicationToOfferPct: pct(reachedOffer, funnelSubmittedDenominator),
      overallApplicationToOfferNote: `Denominator: ${funnelSubmittedDenominator} submitted application(s) (withdrawn excluded).`,
    },
    smallSampleWarning:
      funnelSubmittedDenominator < 5
        ? `Sample size is small (${funnelSubmittedDenominator} submitted application(s)). Conversion percentages become meaningful once at least 5–10 applications are tracked.`
        : null,
    incompleteHistoriesNote:
      'Applications without a recorded final outcome are treated as pending/in-progress rather than assumed rejected.',
  };

  // 3. Resume Performance Intelligence (Feature C)
  const resumePerformance = resumeVersions.map((rv) => {
    const linkedJobs = periodJobs.filter((j) => j.resume_version_id === rv.id);
    const linkedInterviews = linkedJobs.filter((j) =>
      ['interview', 'interviewing', 'offer', 'offer_received'].includes(String(j.status))
    ).length;
    return {
      versionId: rv.id,
      versionName: rv.versionName,
      targetJobTitle: rv.targetJobTitle || 'General',
      suggestionsAcceptedOrEdited: rv.suggestions.filter(
        (s) => s.status === 'accepted' || s.status === 'edited'
      ).length,
      totalSuggestions: rv.suggestions.length,
      linkedApplicationsCount: linkedJobs.length,
      observedInterviewsCount: linkedInterviews,
      observationNote:
        linkedJobs.length < 3
          ? 'Too few linked applications to observe outcome patterns; this reflects content alignment only.'
          : `Observed ${linkedInterviews} interview(s) across ${linkedJobs.length} application(s) (correlation only, not causal proof).`,
    };
  });

  // 4. Skill Demand Intelligence (Feature D & L)
  const demandFreq: Record<string, number> = {};
  const missingFreq: Record<string, number> = {};

  for (const job of discoveredJobs) {
    for (const s of job.extractedRequirements.requiredSkills) {
      demandFreq[s] = (demandFreq[s] ?? 0) + 1;
      if (!userSkills.has(s.toLowerCase())) {
        missingFreq[s] = (missingFreq[s] ?? 0) + 1;
      }
    }
  }
  for (const j of periodJobs) {
    const reqs = JSON.parse(String(j.extracted_requirements_json || '{}')) as {
      requiredSkills?: string[];
    };
    for (const s of reqs.requiredSkills ?? []) {
      demandFreq[s] = (demandFreq[s] ?? 0) + 1;
      if (!userSkills.has(s.toLowerCase())) {
        missingFreq[s] = (missingFreq[s] ?? 0) + 1;
      }
    }
  }

  const sortFreq = (m: Record<string, number>, limit = 8) =>
    Object.entries(m)
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([skill, count]) => ({ skill, count }));

  // 5. Application Outcome Analysis (Feature F)
  const responseDaysList = outcomes
    .map((o) => (o.response_days !== null ? Number(o.response_days) : null))
    .filter((d): d is number => d !== null);
  const avgResponseDays =
    responseDaysList.length > 0
      ? Math.round(responseDaysList.reduce((a, b) => a + b, 0) / responseDaysList.length)
      : null;

  const rejectionReasons = outcomes
    .map((o) => String(o.rejection_reason || '').trim())
    .filter(Boolean);
  const interviewFeedbacks = outcomes
    .map((o) => String(o.interview_feedback || '').trim())
    .filter(Boolean);

  const outcomePatterns: string[] = [];
  if (avgAssessmentAccuracy !== null && avgMockScore !== null) {
    if (avgAssessmentAccuracy > avgMockScore + 10) {
      outcomePatterns.push(
        `Your online assessment accuracy (${avgAssessmentAccuracy}%) is higher than your mock interview average (${avgMockScore}/100). Practicing structured verbal/written explanations may help.`
      );
    }
  }
  if (interviewsCount > 0 && outcomes.length === 0) {
    outcomePatterns.push(
      'You have recorded interview-stage applications without final outcome notes. Recording feedback makes future analysis more accurate.'
    );
  }

  const weakTopics = Array.from(
    new Set([
      ...assessments.flatMap((a) => a.weakTopics),
      ...completedMocks.flatMap((m) => m.summary?.recurringWeaknesses ?? []),
    ])
  ).slice(0, 6);

  return {
    period,
    overview: {
      jobsDiscovered,
      jobsViewed,
      jobsSaved,
      applicationsSubmitted: funnelSubmittedDenominator,
      assessmentsCompleted: assessments.length,
      interviewsAttended: interviewsCount,
      offersReceived: offersCount,
      rejectedApplications: rejectedCount,
      activeApplications: activeApps.length,
      learningActivitiesCompleted: learningCompleted,
      skillsInDevelopment: roadmaps.reduce((s, r) => s + r.skillGaps.length, 0),
    },
    applications: {
      byStatus: statusCounts,
      byRole: sortFreq(byRole, 6),
      byLocation: sortFreq(byLocation, 6),
      byCompany: sortFreq(byCompany, 6),
    },
    preparation: {
      avgRoadmapProgress,
      avgAssessmentAccuracy,
      avgMockScore,
      interviewQuestionsPracticed: interviewQuestions.length,
      resumeVersionsCount: resumeVersions.length,
      weakTopics,
    },
    funnel,
    resumePerformance,
    skillDemand: {
      scopeNote: `Analyzed ${discoveredJobs.length} discovered listing(s) and ${periodJobs.length} saved/targeted job(s) in the selected period. This reflects your collected listings rather than the entire Indian job market.`,
      topRequestedSkills: sortFreq(demandFreq),
      recurringMissingSkills: sortFreq(missingFreq),
    },
    outcomes: {
      recordedCount: outcomes.length,
      avgResponseDays,
      rejectionReasons,
      interviewFeedbacks,
      patterns: outcomePatterns,
    },
  };
}
