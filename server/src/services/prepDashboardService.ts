import { listTargetJobs } from './jobService.js';
import { listResumeVersions } from './resumeImprovementService.js';
import { listLearningRoadmaps } from './roadmapService.js';
import {
  listInterviewQuestions,
  listMockInterviews,
} from './interviewService.js';
import {
  listAssessmentAttempts,
  listBookmarkedAssessmentQuestions,
} from './assessmentService.js';
import { getCareerSnapshot } from './careerSnapshotService.js';

export async function getPreparationDashboard(userId: string) {
  const snapshot = await getCareerSnapshot(userId);
  const jobs = await listTargetJobs(userId);
  const resumeVersions = await listResumeVersions(userId);
  const roadmaps = await listLearningRoadmaps(userId);
  const mockInterviews = await listMockInterviews(userId);
  const interviewQuestions = await listInterviewQuestions(userId);
  const assessmentAttempts = await listAssessmentAttempts(userId);
  const bookmarkedAssessmentQuestions = await listBookmarkedAssessmentQuestions(userId);

  const pendingLearningTasks = roadmaps.flatMap((r) =>
    r.weeks.flatMap((w) =>
      w.tasks
        .filter((t) => !t.completed)
        .map((t) => ({ ...t, roadmapId: r.id, roadmapTitle: r.title, weekNumber: w.weekNumber }))
    )
  );

  const skillsInProgress = Array.from(
    new Map(
      roadmaps.flatMap((r) =>
        r.skillGaps.map((g) => [
          g.skill.toLowerCase(),
          {
            skill: g.skill,
            priority: g.priority,
            proficiency: g.currentProficiency,
            hasInProfile: g.hasInProfile,
            demonstratedInAssessments: g.demonstratedInAssessments,
          },
        ])
      )
    ).values()
  );

  const weakAssessmentTopics = snapshot.assessmentSignals.weakTopics.map((w) => w.topic).slice(0, 6);
  const bookmarkedInterviewQuestions = interviewQuestions.filter((q) => q.bookmarked);

  const totalSuggestions = resumeVersions.reduce((s, v) => s + v.suggestions.length, 0);
  const resolvedSuggestions = resumeVersions.reduce(
    (s, v) => s + v.suggestions.filter((sg) => sg.status !== 'pending').length,
    0
  );

  // Pull recommendations directly from the central CareerSnapshot (zero competing heuristics)
  const recommendedNextActions = snapshot.recommendedNextActions.slice(0, 4).map((a) => ({
    key: a.key,
    priority: a.priority,
    title: a.title,
    reason: a.reason,
    supportingData: a.supportingData,
    supportingEvidence: a.supportingEvidence,
    path: a.path,
    cta: a.cta,
  }));

  return {
    primaryNextAction: recommendedNextActions[0] ?? {
      title: 'Add a Target Job Description or take a baseline Assessment',
      reason: 'Setting a target role or completing a practice assessment populates personalized next steps.',
      path: '/jobs',
      cta: 'Add Target Job',
    },
    recommendedNextActions,
    snapshotMeta: {
      version: snapshot.version,
      generatedAt: snapshot.generatedAt,
      freshnessStatus: snapshot.freshnessStatus,
    },
    targetJobsCount: jobs.length,
    topTargetJob: jobs[0] ?? null,
    activeRoadmaps: roadmaps,
    skillsInProgress,
    pendingLearningTasks: pendingLearningTasks.slice(0, 6),
    completedLearningTasksCount: snapshot.learningSignals.completedRoadmapTasks,
    recentMockInterviews: mockInterviews.slice(0, 4),
    weakInterviewTopics: snapshot.interviewSignals.recurringWeaknesses,
    interviewDimensions: {
      technicalKnowledgeAvg: snapshot.interviewSignals.technicalKnowledgeAvg,
      communicationAvg: snapshot.interviewSignals.communicationAvg,
      problemSolvingAvg: snapshot.interviewSignals.problemSolvingAvg,
    },
    recentAssessments: assessmentAttempts.slice(0, 5),
    avgAssessmentAccuracy: snapshot.assessmentSignals.avgAccuracy,
    weakAssessmentTopics,
    bookmarkedInterviewCount: bookmarkedInterviewQuestions.length,
    bookmarkedAssessmentCount: bookmarkedAssessmentQuestions.length,
    resumeImprovement: {
      versionsCount: resumeVersions.length,
      totalSuggestions,
      resolvedSuggestions,
      latestVersionName: resumeVersions[0]?.versionName ?? null,
    },
    readinessDistinction: {
      learningActivitiesCompleted: snapshot.learningSignals.completedRoadmapTasks,
      assessmentsPassedCount: assessmentAttempts.filter((a) => a.accuracy >= 70).length,
      profileClaimedSkillsCount: snapshot.evidenceSummary.claimedSkillsCount,
      experienceEvidencedSkillsCount: snapshot.evidenceSummary.projectEvidencedSkillsCount,
      assessedSkillsCount: snapshot.evidenceSummary.assessedSkillsCount,
    },
  };
}
