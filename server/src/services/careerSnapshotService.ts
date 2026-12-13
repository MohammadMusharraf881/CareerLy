import { getAsyncDb } from '../db/dbAdapter.js';
import type {
  CareerSnapshot,
  ConsolidatedSkillOverview,
  JobStatus,
  SkillEvidenceRecord,
  SnapshotRecommendation,
} from '../types/index.js';
import { getCareerProfile } from './profileService.js';
import { getActiveResumeAsync } from './resumeService.js';
import { listTargetJobs } from './jobService.js';
import { getJobPreferences } from './jobMatchingService.js';
import { searchDiscoveredJobs } from './jobDiscoveryService.js';
import { listAssessmentAttempts } from './assessmentService.js';
import { listInterviewQuestions, listMockInterviews } from './interviewService.js';
import { listLearningRoadmaps } from './roadmapService.js';
import { listResumeVersions } from './resumeImprovementService.js';
import {
  consolidateSkillEvidence,
  syncUserSkillEvidence,
} from './skillEvidenceService.js';
import { normalizeSkillKey, ROLE_SKILL_BENCHMARKS } from './skillNormalization.js';
import { invalidateCareerSnapshot } from './snapshotInvalidation.js';

export { invalidateCareerSnapshot };

const rebuildQueues = new Map<string, Promise<unknown>>();
const inFlightLazyRebuilds = new Map<string, Promise<CareerSnapshot>>();

function enqueueForUser<T>(userId: string, fn: () => Promise<T>): Promise<T> {
  const prev = rebuildQueues.get(userId) ?? Promise.resolve();
  const next = prev.then(fn, fn);
  const cleanup = next.then(
    () => {
      if (rebuildQueues.get(userId) === cleanup) rebuildQueues.delete(userId);
    },
    () => {
      if (rebuildQueues.get(userId) === cleanup) rebuildQueues.delete(userId);
    }
  );
  rebuildQueues.set(userId, cleanup);
  return next;
}

function redactErrorMessage(err: unknown): string {
  const msg = err instanceof Error ? err.message : 'Snapshot rebuild failed';
  return msg.slice(0, 240);
}

function buildRoleReadinessFromEvidence(
  targetRole: string,
  benchmarkSkills: string[],
  skillsByNorm: Map<string, ConsolidatedSkillOverview>,
  hasProjects: boolean,
  hasSummaryAndEdu: boolean
): CareerSnapshot['roleReadiness'][number] {
  const claimedMatched: string[] = [];
  const projectEvidenced: string[] = [];
  const assessedMatched: string[] = [];
  const interviewObserved: string[] = [];
  const learningOnlySkills: string[] = [];
  const missingSkills: string[] = [];
  const evidenceCitations: string[] = [];

  for (const skill of benchmarkSkills) {
    const norm = normalizeSkillKey(skill);
    const ev = skillsByNorm.get(norm);
    if (!ev) {
      missingSkills.push(skill);
      continue;
    }

    if (ev.claimed || ev.projectEvidenced || ev.assessed || ev.interviewObserved) {
      if (ev.claimed) claimedMatched.push(skill);
      if (ev.projectEvidenced) projectEvidenced.push(skill);
      if (ev.assessed) {
        assessedMatched.push(skill);
        if (ev.latestAssessmentAccuracy !== null) {
          evidenceCitations.push(
            `${skill}: ${ev.latestAssessmentAccuracy}% assessment accuracy`
          );
        }
      }
      if (ev.interviewObserved) {
        interviewObserved.push(skill);
      }
    } else if (ev.learningCompleted) {
      // Explicitly keep learning-only separate from verified/claimed proficiency!
      learningOnlySkills.push(skill);
      missingSkills.push(skill);
      evidenceCitations.push(`${skill}: learning activity completed (unverified proficiency)`);
    } else {
      missingSkills.push(skill);
    }
  }

  const denom = Math.max(1, benchmarkSkills.length);
  const claimedCov =
    benchmarkSkills.filter((s) => {
      const ev = skillsByNorm.get(normalizeSkillKey(s));
      return Boolean(ev && (ev.claimed || ev.projectEvidenced || ev.assessed));
    }).length / denom;

  const projectRatio = projectEvidenced.length / denom;
  const assessedVerifiedCount = benchmarkSkills.filter((s) => {
    const ev = skillsByNorm.get(normalizeSkillKey(s));
    return Boolean(ev?.assessed && (ev.latestAssessmentAccuracy ?? 0) >= 70 && !ev.needsReview);
  }).length;
  const assessedRatio = assessedVerifiedCount / denom;
  const interviewRatio = interviewObserved.length / denom;

  // Deterministic role-specific evidence score (0–100):
  // 40 pts claimed/listed coverage, 20 pts project proof, 20 pts role-relevant verified assessments,
  // 10 pts interview observation, 10 pts baseline profile depth (projects + summary/edu).
  let evidencePoints = Math.round(claimedCov * 40 + projectRatio * 20 + assessedRatio * 20 + interviewRatio * 10);
  if (hasProjects) evidencePoints += 5;
  if (hasSummaryAndEdu) evidencePoints += 5;
  evidencePoints = Math.min(100, evidencePoints);

  let classification: CareerSnapshot['roleReadiness'][number]['classification'] = 'Developing';
  if (evidencePoints >= 75 && missingSkills.length <= 1 && (assessedVerifiedCount > 0 || projectEvidenced.length > 0)) {
    classification = 'Strong Evidence of Alignment';
  } else if (evidencePoints >= 55) {
    classification = 'Demonstrating Readiness';
  } else if (evidencePoints >= 30) {
    classification = 'Building Competence';
  }

  const gaps: string[] = [];
  if (missingSkills.length > 0) {
    gaps.push(`Missing or unverified role skills: ${missingSkills.join(', ')}.`);
  }
  if (assessedMatched.length === 0) {
    gaps.push(`No assessments completed directly covering ${targetRole} skills yet.`);
  }
  if (!hasProjects) {
    gaps.push('No projects recorded yet to demonstrate practical implementation.');
  }

  return {
    targetRole,
    classification,
    evidencePoints,
    claimedMatched,
    projectEvidenced,
    assessedMatched,
    interviewObserved,
    learningOnlySkills,
    missingSkills,
    evidenceCitations,
    gaps,
    disclaimer:
      'Readiness reflects verified skill evidence in Careerly (distinguishing claimed, project, assessed, interview, and learning signals) and never guarantees hiring outcomes.',
  };
}

/**
 * Evaluates readiness for any target role deterministically using an existing CareerSnapshot.
 */
export function evaluateRoleReadinessFromSnapshot(
  snapshot: CareerSnapshot,
  targetRole: string
): CareerSnapshot['roleReadiness'][number] {
  const existing = snapshot.roleReadiness.find(
    (r) => r.targetRole.toLowerCase() === targetRole.trim().toLowerCase()
  );
  if (existing) return existing;

  const skillsByNorm = new Map(snapshot.skillsOverview.map((s) => [s.normalizedSkill, s]));
  const benchmark =
    ROLE_SKILL_BENCHMARKS[targetRole] ?? ['Python', 'SQL', 'Communication', 'Problem Solving'];
  const hasProjects = snapshot.profileSummary.projectCount > 0;
  const hasSummaryAndEdu =
    snapshot.profileSummary.completionPercentage >= 50 &&
    snapshot.profileSummary.educationCount > 0;

  return buildRoleReadinessFromEvidence(
    targetRole,
    benchmark,
    skillsByNorm,
    hasProjects,
    hasSummaryAndEdu
  );
}

async function assembleCareerSnapshot(
  userId: string,
  version: number,
  generatedAt: string,
  evidenceRecords: SkillEvidenceRecord[]
): Promise<CareerSnapshot> {
  const db = getAsyncDb();
  const profile = await getCareerProfile(userId);
  const activeResume = await getActiveResumeAsync(userId);
  const prefs = await getJobPreferences(userId);
  const targetJobs = await listTargetJobs(userId);
  const assessments = await listAssessmentAttempts(userId);
  const mocks = await listMockInterviews(userId);
  const interviewQuestions = await listInterviewQuestions(userId);
  const roadmaps = await listLearningRoadmaps(userId);
  const resumeVersions = await listResumeVersions(userId);
  const { jobs: discoveredJobs } = await searchDiscoveredJobs({ limit: 200, includeExpired: true });

  const consolidatedSkills = consolidateSkillEvidence(evidenceRecords);
  const skillsByNorm = new Map(consolidatedSkills.map((s) => [s.normalizedSkill, s]));

  // Weak topics across assessments with normalized skill mapping
  const weakTopicMap = new Map<
    string,
    { topic: string; normalizedSkill: string; latestAccuracy: number | null; lastAttemptAt: string }
  >();
  for (const a of assessments) {
    for (const topic of a.weakTopics) {
      const norm = normalizeSkillKey(topic);
      if (!norm || weakTopicMap.has(norm)) continue;
      const ev = skillsByNorm.get(norm);
      weakTopicMap.set(norm, {
        topic,
        normalizedSkill: norm,
        latestAccuracy: ev?.latestAssessmentAccuracy ?? a.accuracy,
        lastAttemptAt: a.createdAt,
      });
    }
  }

  const avgAccuracy =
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

  const answeredEvalTurns = completedMocks.flatMap((m) =>
    m.turns.map((t) => t.evaluation).filter((e): e is NonNullable<typeof e> => Boolean(e))
  );
  const avgDim = (picker: (c: NonNullable<(typeof answeredEvalTurns)[number]>['criteria']) => number) =>
    answeredEvalTurns.length > 0
      ? Math.round(
          (answeredEvalTurns.reduce((s, ev) => s + picker(ev.criteria), 0) /
            answeredEvalTurns.length) *
            10
        )
      : null;

  const technicalKnowledgeAvg = avgDim((c) => c.technicalCorrectness);
  const communicationAvg = avgDim((c) => (c.clarity + c.structure) / 2);
  const problemSolvingAvg = avgDim((c) => (c.practicalExamples + c.completeness) / 2);

  const recurringWeaknesses = Array.from(
    new Set(completedMocks.flatMap((m) => m.summary?.recurringWeaknesses ?? []))
  ).slice(0, 6);

  const allTasks = roadmaps.flatMap((r) => r.weeks.flatMap((w) => w.tasks));
  const completedTasks = allTasks.filter((t) => t.completed);
  const avgRoadmapProgressPct =
    roadmaps.length > 0
      ? Math.round(roadmaps.reduce((s, r) => s + r.progressPercentage, 0) / roadmaps.length)
      : 0;

  const completedResourcesRows = await db.all<{ resource_id: string; skill: string }>(
    'SELECT resource_id, skill FROM learning_resource_progress WHERE user_id = ? AND completed = 1',
    userId
  );

  // Track learning lifecycle cleanly: not_started -> started -> completed -> assessed (verified)
  const learningSkillMap = new Map<
    string,
    { skill: string; normalizedSkill: string; status: 'not_started' | 'started' | 'completed' | 'assessed' }
  >();
  for (const rm of roadmaps) {
    const rmTasks = rm.weeks.flatMap((w) => w.tasks);
    for (const gap of rm.skillGaps) {
      const norm = normalizeSkillKey(gap.skill);
      if (!norm) continue;
      const ev = skillsByNorm.get(norm);
      const skillTasks = rmTasks.filter((t) => normalizeSkillKey(t.skill) === norm);
      const allSkillDone = skillTasks.length > 0 && skillTasks.every((t) => t.completed);
      const someSkillDone = skillTasks.some((t) => t.completed);

      let status: 'not_started' | 'started' | 'completed' | 'assessed' = 'not_started';
      if (ev?.assessed && (ev.latestAssessmentAccuracy ?? 0) >= 70 && !ev.needsReview) {
        status = 'assessed';
      } else if (allSkillDone) {
        status = 'completed';
      } else if (someSkillDone || gap.currentProficiency !== 'not_started') {
        status = 'started';
      }
      learningSkillMap.set(norm, { skill: gap.skill, normalizedSkill: norm, status });
    }
  }
  for (const r of completedResourcesRows) {
    const norm = normalizeSkillKey(r.skill);
    if (!norm || learningSkillMap.has(norm)) continue;
    const ev = skillsByNorm.get(norm);
    const status =
      ev?.assessed && (ev.latestAssessmentAccuracy ?? 0) >= 70 && !ev.needsReview
        ? 'assessed'
        : 'completed';
    learningSkillMap.set(norm, { skill: r.skill, normalizedSkill: norm, status });
  }

  // Resume claims vs demonstrated evidence comparison
  const claimedSkills = consolidatedSkills.filter((s) => s.claimed);
  const demonstratedSkills = consolidatedSkills.filter(
    (s) =>
      s.projectEvidenced ||
      (s.assessed && (s.latestAssessmentAccuracy ?? 0) >= 70 && !s.needsReview) ||
      (s.interviewObserved && !s.needsReview)
  );
  const unverifiedClaimedSkills = claimedSkills
    .filter(
      (s) =>
        !s.projectEvidenced &&
        !(s.assessed && (s.latestAssessmentAccuracy ?? 0) >= 70) &&
        !s.interviewObserved
    )
    .map((s) => s.displayName);

  // Target job & demand summary
  const missingFreq: Record<string, number> = {};
  for (const job of targetJobs) {
    for (const s of job.fitAnalysis.missingCriticalSkills) {
      missingFreq[s] = (missingFreq[s] ?? 0) + 1;
    }
  }

  const demandFreq: Record<string, number> = {};
  for (const dj of discoveredJobs) {
    for (const s of dj.extractedRequirements.requiredSkills) {
      demandFreq[s] = (demandFreq[s] ?? 0) + 1;
    }
  }

  const APPLIED_STATUSES = new Set<JobStatus>([
    'applied',
    'assessment',
    'interview',
    'interviewing',
    'offer',
    'offer_received',
    'rejected',
  ]);
  const ACTIVE_STATUSES = new Set<JobStatus>([
    'saved',
    'planning_to_apply',
    'preparing',
    'applied',
    'assessment',
    'interview',
    'interviewing',
  ]);

  const outcomesRows = await db.all<{
    outcome: string;
    rejection_reason: string;
    interview_feedback: string;
  }>(
    'SELECT outcome, rejection_reason, interview_feedback FROM application_outcomes WHERE user_id = ?',
    userId
  );

  const submittedCount = targetJobs.filter((j) => APPLIED_STATUSES.has(j.status)).length;
  const interviewsCount = targetJobs.filter((j) =>
    ['interview', 'interviewing', 'offer', 'offer_received'].includes(j.status)
  ).length;
  const offersCount = targetJobs.filter((j) => ['offer', 'offer_received'].includes(j.status)).length;
  const rejectedCount = targetJobs.filter((j) => j.status === 'rejected').length;
  const withdrawnCount = targetJobs.filter((j) => j.status === 'withdrawn').length;

  const outcomeAdjustedInsights: string[] = [];
  if (rejectedCount > 0 && interviewsCount === 0 && submittedCount > 0) {
    outcomeAdjustedInsights.push(
      `${rejectedCount} application(s) closed without reaching interviews. Strengthening resume keyword alignment and verifiable project bullets may help, though outcomes do not pinpoint a specific missing skill.`
    );
  }
  if (interviewsCount > 0 && offersCount === 0 && completedMocks.length === 0) {
    outcomeAdjustedInsights.push(
      `You have reached ${interviewsCount} interview stage(s) with no completed mock interviews recorded yet—practicing structured mock interviews can strengthen delivery.`
    );
  }
  const feedbackNotes = outcomesRows.map((o) => o.interview_feedback.trim()).filter(Boolean);
  if (feedbackNotes.length > 0) {
    outcomeAdjustedInsights.push(
      `Recorded interview feedback mentions: "${feedbackNotes[0].slice(0, 120)}".`
    );
  }
  if (avgAccuracy !== null && avgMockScore !== null && avgAccuracy > avgMockScore + 12) {
    outcomeAdjustedInsights.push(
      `Conceptual assessment accuracy (${avgAccuracy}%) exceeds mock interview average (${avgMockScore}/100); focus on explaining concepts verbally with STAR examples.`
    );
  }

  // Role-specific readiness evaluation across user's actual target roles / jobs
  const roleTargets = new Map<string, string[]>();
  for (const r of prefs.targetRoles) {
    const trimmed = r.trim();
    if (!trimmed) continue;
    roleTargets.set(trimmed, ROLE_SKILL_BENCHMARKS[trimmed] ?? ['SQL', 'Python', 'Communication']);
  }
  for (const tj of targetJobs) {
    const reqSkills = tj.extractedRequirements.requiredSkills;
    const bench =
      reqSkills.length > 0
        ? reqSkills
        : ROLE_SKILL_BENCHMARKS[tj.title] ?? ['SQL', 'Python', 'Communication'];
    if (!roleTargets.has(tj.title)) {
      roleTargets.set(tj.title, bench);
    }
  }

  const hasProjects = profile.projects.length > 0;
  const hasSummaryAndEdu =
    profile.professionalSummary.summary.trim().length >= 30 && profile.education.length > 0;

  const roleReadiness = Array.from(roleTargets.entries()).map(([role, bench]) =>
    buildRoleReadinessFromEvidence(role, bench, skillsByNorm, hasProjects, hasSummaryAndEdu)
  );

  // Unified Next-Best-Action Recommendation Engine
  const hiddenActionRows = await db.all<{ action_key: string }>(
    'SELECT action_key FROM next_best_actions_state WHERE user_id = ?',
    userId
  );
  const hiddenKeys = new Set(hiddenActionRows.map((r) => r.action_key));

  const sortedMissing = Object.entries(missingFreq)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([skill, count]) => ({ skill, count }));
  const sortedDemand = Object.entries(demandFreq)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([skill, count]) => ({ skill, count }));

  const weakTopicsList = Array.from(weakTopicMap.values());
  const candidates: SnapshotRecommendation[] = [];

  if (activeResume?.processingStatus === 'review_required') {
    candidates.push({
      key: `review-resume-${activeResume.id}`,
      priority: 'high',
      title: `Review extracted fields from "${activeResume.originalFilename}"`,
      reason: 'Confirming extracted skills and experience syncs your verified profile with job matching and readiness.',
      supportingData: 'Resume Upload status: review_required',
      supportingEvidence: [`Active resume: ${activeResume.originalFilename}`],
      sourceModule: 'resumes',
      path: '/resume',
      cta: 'Review Resume Data',
    });
  }

  if (sortedMissing.length > 0) {
    const topMissing = sortedMissing[0];
    candidates.push({
      key: `skill-gap-${normalizeSkillKey(topMissing.skill)}`,
      priority: 'high',
      title: `Build ${topMissing.skill} proficiency`,
      reason: `${topMissing.skill} is missing from your skill evidence and requested in ${topMissing.count} of your target job(s).`,
      supportingData: `Target Jobs Demand (${topMissing.count} listing(s))`,
      supportingEvidence: targetJobs
        .filter((j) => j.fitAnalysis.missingCriticalSkills.includes(topMissing.skill))
        .slice(0, 3)
        .map((j) => `Required by ${j.title}${j.company ? ` (${j.company})` : ''}`),
      sourceModule: 'target_jobs',
      path: '/roadmaps',
      cta: 'Open Learning Roadmaps',
    });
  }

  if (weakTopicsList.length > 0) {
    const weak = weakTopicsList[0];
    candidates.push({
      key: `revise-topic-${weak.normalizedSkill.replace(/\s+/g, '-')}`,
      priority: 'revision',
      title: `Revise weak assessment topic: ${weak.topic}`,
      reason: `Your recent assessment recorded ${weak.latestAccuracy ?? 'low'}% accuracy on ${weak.topic}.`,
      supportingData: `${assessments.length} assessment attempt(s) analyzed`,
      supportingEvidence: [`Assessment weak topic: ${weak.topic} (${weak.latestAccuracy ?? 'needs review'}%)`],
      sourceModule: 'assessment_attempts',
      path: '/assessments',
      cta: 'Practice Assessments',
    });
  }

  if (rejectedCount > 0 && interviewsCount === 0 && targetJobs.length > 0) {
    candidates.push({
      key: 'outcome-resume-alignment',
      priority: 'medium',
      title: 'Refine resume positioning for active target roles',
      reason: 'Recent applications ended prior to interviews. Improving bullet evidence can strengthen screening clarity (without implying a specific missing skill).',
      supportingData: `${submittedCount} submitted · ${rejectedCount} rejected · ${resumeVersions.length} resume version(s)`,
      supportingEvidence: [`Observed funnel: ${rejectedCount} pre-interview rejection(s)`],
      sourceModule: 'application_outcomes',
      path: '/resume-improvement',
      cta: 'Open Resume Studio',
    });
  }

  if ((interviewsCount > 0 || profile.projects.length > 0) && completedMocks.length === 0) {
    candidates.push({
      key: 'practice-projects-interview',
      priority: 'preparation',
      title:
        profile.projects.length > 0
          ? `Practice explaining "${profile.projects[0].title}" in a Mock Interview`
          : 'Complete a baseline Mock Interview',
      reason: 'Completing a structured mock interview verifies technical & communication delivery alongside written skills.',
      supportingData: `${profile.projects.length} project(s) · 0 completed mock interviews`,
      supportingEvidence:
        profile.projects.length > 0
          ? [`Project listed: ${profile.projects[0].title}`]
          : ['No mock interviews completed yet'],
      sourceModule: 'mock_interviews',
      path: '/mock-interview',
      cta: 'Start Mock Interview',
    });
  } else if (
    technicalKnowledgeAvg !== null &&
    communicationAvg !== null &&
    (technicalKnowledgeAvg < 65 || communicationAvg < 65)
  ) {
    const dimFocus = technicalKnowledgeAvg < communicationAvg ? 'technical depth' : 'STAR clarity & structure';
    candidates.push({
      key: 'mock-dimension-practice',
      priority: 'preparation',
      title: `Practice Mock Interviews focusing on ${dimFocus}`,
      reason: `Interview evaluations scored technical depth at ${technicalKnowledgeAvg}/100 and communication at ${communicationAvg}/100.`,
      supportingData: `${completedMocks.length} completed mock interview(s)`,
      supportingEvidence: recurringWeaknesses.slice(0, 2),
      sourceModule: 'mock_interviews',
      path: '/mock-interview',
      cta: 'Practice Mock Interview',
    });
  }

  if (unverifiedClaimedSkills.length > 0 && assessments.length === 0) {
    candidates.push({
      key: 'verify-claimed-skills',
      priority: 'medium',
      title: `Verify claimed skills (${unverifiedClaimedSkills.slice(0, 3).join(', ')})`,
      reason: 'Skills listed on your profile or resume have not yet been verified through an online assessment or project.',
      supportingData: `${unverifiedClaimedSkills.length} unverified claimed skill(s)`,
      supportingEvidence: unverifiedClaimedSkills.slice(0, 3).map((s) => `Claimed only: ${s}`),
      sourceModule: 'skill_evidence',
      path: '/assessments',
      cta: 'Take Assessment',
    });
  }

  const savedReadyJob = targetJobs.find((j) => j.status === 'saved' && j.fitAnalysis.fitScore >= 65);
  if (savedReadyJob) {
    candidates.push({
      key: `apply-saved-${savedReadyJob.id}`,
      priority: 'application',
      title: `Review saved job: ${savedReadyJob.title}${savedReadyJob.company ? ` at ${savedReadyJob.company}` : ''}`,
      reason: `This saved job matches ${savedReadyJob.fitAnalysis.fitScore}% of your current profile and preferences.`,
      supportingData: `Unified Job Match (${savedReadyJob.fitAnalysis.fitScore}%)`,
      supportingEvidence: savedReadyJob.fitAnalysis.matchedSkills.slice(0, 4).map((s) => `Matched: ${s}`),
      sourceModule: 'target_jobs',
      path: '/jobs',
      cta: 'Review & Apply',
    });
  }

  const nextPendingTask = allTasks.find((t) => !t.completed);
  if (roadmaps.length > 0 && nextPendingTask) {
    candidates.push({
      key: `roadmap-task-${nextPendingTask.id}`,
      priority: 'medium',
      title: `Continue roadmap task: ${nextPendingTask.title}`,
      reason: `Part of "${roadmaps[0].title}" (${roadmaps[0].progressPercentage}% complete).`,
      supportingData: `Learning Roadmap: ${roadmaps[0].progressPercentage}%`,
      supportingEvidence: [`Roadmap skill: ${nextPendingTask.skill}`],
      sourceModule: 'learning_roadmaps',
      path: '/roadmaps',
      cta: 'Continue Roadmap',
    });
  }

  if (profile.completion.percentage < 100 && candidates.length < 3) {
    candidates.push({
      key: 'complete-career-profile',
      priority: 'medium',
      title: 'Complete remaining Career Profile sections',
      reason: profile.completion.recommendations[0] || 'Adding complete profile details improves matching accuracy.',
      supportingData: `Profile Completion: ${profile.completion.percentage}%`,
      supportingEvidence: profile.completion.recommendations.slice(0, 2),
      sourceModule: 'career_profiles',
      path: '/profile',
      cta: 'Update Profile',
    });
  }

  const recommendedNextActions = candidates.filter((c) => !hiddenKeys.has(c.key)).slice(0, 6);

  return {
    userId,
    version,
    generatedAt,
    freshnessStatus: 'fresh',
    staleReason: '',
    lastError: '',
    profileSummary: {
      careerStage: profile.careerStage,
      completionPercentage: profile.completion.percentage,
      hasActiveResume: Boolean(activeResume),
      resumeFilename: activeResume?.originalFilename ?? null,
      resumeStatus: activeResume?.processingStatus ?? null,
      educationCount: profile.education.length,
      workExperienceCount: profile.workExperience.length,
      projectCount: profile.projects.length,
      certificationCount: profile.certifications.length,
    },
    resumeIntelligence: {
      versionsCount: resumeVersions.length,
      latestVersionName: resumeVersions[0]?.versionName ?? null,
      claimedSkillsCount: claimedSkills.length,
      demonstratedSkillsCount: demonstratedSkills.length,
      unverifiedClaimedSkills: unverifiedClaimedSkills.slice(0, 10),
    },
    skillsOverview: consolidatedSkills,
    evidenceSummary: {
      totalRecords: evidenceRecords.length,
      uniqueSkillsCount: consolidatedSkills.length,
      claimedSkillsCount: claimedSkills.length,
      projectEvidencedSkillsCount: consolidatedSkills.filter((s) => s.projectEvidenced).length,
      assessedSkillsCount: consolidatedSkills.filter((s) => s.assessed).length,
      interviewObservedSkillsCount: consolidatedSkills.filter((s) => s.interviewObserved).length,
      learningCompletedSkillsCount: consolidatedSkills.filter((s) => s.learningCompleted).length,
    },
    assessmentSignals: {
      totalAttempts: assessments.length,
      avgAccuracy,
      weakTopics: weakTopicsList,
    },
    interviewSignals: {
      completedMockCount: completedMocks.length,
      avgMockScore,
      technicalKnowledgeAvg,
      communicationAvg,
      problemSolvingAvg,
      practicedQuestionCount: interviewQuestions.length,
      recurringWeaknesses,
    },
    learningSignals: {
      roadmapsCount: roadmaps.length,
      totalRoadmapTasks: allTasks.length,
      completedRoadmapTasks: completedTasks.length,
      avgRoadmapProgressPct,
      completedResourcesCount: completedResourcesRows.length,
      skillsStatus: Array.from(learningSkillMap.values()),
    },
    targetJobsSummary: {
      preferredRoles: prefs.targetRoles,
      totalTargetJobs: targetJobs.length,
      activeApplications: targetJobs.filter((j) => ACTIVE_STATUSES.has(j.status)).length,
      jobs: targetJobs.map((j) => ({
        id: j.id,
        title: j.title,
        company: j.company,
        status: j.status,
        fitScore: j.fitAnalysis.fitScore,
        classification: j.fitAnalysis.classification ?? 'potential_match',
        matchedSkills: j.fitAnalysis.matchedSkills,
        partialMatches: j.fitAnalysis.partialMatches ?? [],
        missingCriticalSkills: j.fitAnalysis.missingCriticalSkills,
      })),
      recurringMissingSkills: sortedMissing,
      discoveredJobDemandTopSkills: sortedDemand,
    },
    outcomeSignals: {
      submittedCount,
      interviewsCount,
      offersCount,
      rejectedCount,
      withdrawnCount,
      recordedOutcomesCount: outcomesRows.length,
      rejectionNotesCount: outcomesRows.filter((o) => o.rejection_reason.trim().length > 0).length,
      interviewFeedbackCount: feedbackNotes.length,
      outcomeAdjustedInsights,
      guardrailNote:
        'Application outcomes and rejections reflect observed hiring funnel activity only and are never treated as proof of a skill deficiency.',
    },
    roleReadiness,
    recommendedNextActions,
  };
}

export interface SnapshotRebuildHooks {
  /** Optional internal hook for testing failure recovery before cache commit */
  beforePersist?: () => void;
}

async function rebuildSnapshotInternal(
  userId: string,
  hooks?: SnapshotRebuildHooks
): Promise<CareerSnapshot> {
  const db = getAsyncDb();
  const existing = await db.get<{
    snapshot_json: string;
    version: number;
    stale_reason: string;
    generated_at: string;
  }>(
    'SELECT snapshot_json, version, stale_reason, generated_at FROM career_snapshots WHERE user_id = ?',
    userId
  );

  const hasValidPrevious =
    Boolean(existing) &&
    existing!.snapshot_json.trim().length > 2 &&
    existing!.snapshot_json.trim() !== '{}' &&
    existing!.generated_at.length > 0;

  try {
    const evidence = await syncUserSkillEvidence(userId);
    const nextVersion = (existing?.version ?? 0) + 1;
    const now = new Date().toISOString();
    const snapshot = await assembleCareerSnapshot(userId, nextVersion, now, evidence);

    if (hooks?.beforePersist) {
      hooks.beforePersist();
    }

    await db.run(
      `INSERT INTO career_snapshots (user_id, snapshot_json, version, is_stale, stale_reason, generated_at, last_error, updated_at)
       VALUES (?, ?, ?, 0, '', ?, '', ?)
       ON CONFLICT(user_id) DO UPDATE SET
         snapshot_json = excluded.snapshot_json,
         version = excluded.version,
         is_stale = 0,
         stale_reason = '',
         generated_at = excluded.generated_at,
         last_error = '',
         updated_at = excluded.updated_at`,
      userId,
      JSON.stringify(snapshot),
      nextVersion,
      now,
      now
    );

    return snapshot;
  } catch (err) {
    const safeError = redactErrorMessage(err);
    const now = new Date().toISOString();

    if (hasValidPrevious && existing) {
      await db.run(
        'UPDATE career_snapshots SET is_stale = 1, last_error = ?, updated_at = ? WHERE user_id = ?',
        safeError,
        now,
        userId
      );

      const previous = JSON.parse(existing.snapshot_json) as CareerSnapshot;
      return {
        ...previous,
        freshnessStatus: 'stale',
        staleReason: existing.stale_reason || 'rebuild_failed',
        lastError: safeError,
      };
    }

    throw err;
  }
}

/**
 * Returns the user's career snapshot.
 * - Serves cached snapshot directly when fresh (is_stale = 0).
 * - Coalesces concurrent lazy reads when stale onto a single serialized rebuild.
 */
export async function getCareerSnapshot(userId: string): Promise<CareerSnapshot> {
  const db = getAsyncDb();
  const row = await db.get<{
    snapshot_json: string;
    is_stale: number;
    stale_reason: string;
    last_error: string;
    generated_at: string;
  }>(
    'SELECT snapshot_json, is_stale, stale_reason, last_error, generated_at FROM career_snapshots WHERE user_id = ?',
    userId
  );

  if (row && row.is_stale === 0 && row.generated_at) {
    const cached = JSON.parse(row.snapshot_json) as CareerSnapshot;
    return {
      ...cached,
      freshnessStatus: 'fresh',
      staleReason: '',
      lastError: '',
    };
  }

  const existingPromise = inFlightLazyRebuilds.get(userId);
  if (existingPromise) {
    return existingPromise;
  }

  const promise = enqueueForUser(userId, () => rebuildSnapshotInternal(userId)).finally(() => {
    if (inFlightLazyRebuilds.get(userId) === promise) {
      inFlightLazyRebuilds.delete(userId);
    }
  });
  inFlightLazyRebuilds.set(userId, promise);
  return promise;
}

/**
 * Explicitly rebuilds the snapshot from authoritative domain records.
 * Concurrent refreshes for the same user are serialized safely.
 */
export async function refreshCareerSnapshot(
  userId: string,
  hooks?: SnapshotRebuildHooks
): Promise<CareerSnapshot> {
  return enqueueForUser(userId, () => rebuildSnapshotInternal(userId, hooks));
}
