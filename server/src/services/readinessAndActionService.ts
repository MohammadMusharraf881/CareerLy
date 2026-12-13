import crypto from 'node:crypto';
import { getAsyncDb } from '../db/dbAdapter.js';
import type { LearningRoadmap, RoadmapTask, SkillGapItem } from '../types/index.js';
import { getCareerProfile } from './profileService.js';
import { collectUserSkillSet, listTargetJobs } from './jobService.js';
import { listAssessmentAttempts } from './assessmentService.js';
import { listMockInterviews } from './interviewService.js';
import { getLearningRoadmap } from './roadmapService.js';
import { getComprehensiveCareerAnalytics, type AnalyticsPeriod } from './careerAnalyticsService.js';
import { invalidateCareerSnapshotAsync } from './snapshotInvalidation.js';
import {
  evaluateRoleReadinessFromSnapshot,
  getCareerSnapshot,
} from './careerSnapshotService.js';
import { ROLE_SKILL_BENCHMARKS } from './skillNormalization.js';

export { ROLE_SKILL_BENCHMARKS };

export type ReadinessClassification =
  | 'Developing'
  | 'Building Competence'
  | 'Demonstrating Readiness'
  | 'Strong Evidence of Alignment';

export async function evaluateRoleReadiness(userId: string, targetRole: string) {
  const snapshot = await getCareerSnapshot(userId);
  const roleEval = evaluateRoleReadinessFromSnapshot(snapshot, targetRole);
  const totalBench =
    ROLE_SKILL_BENCHMARKS[targetRole]?.length ||
    roleEval.claimedMatched.length + roleEval.missingSkills.length;

  const strengths: string[] = [];
  if (roleEval.claimedMatched.length > 0) {
    strengths.push(
      `Profile/Resume includes ${roleEval.claimedMatched.length}/${totalBench} role skills (${roleEval.claimedMatched.join(', ')}).`
    );
  }
  if (roleEval.projectEvidenced.length > 0) {
    strengths.push(`Project/Work evidence found for: ${roleEval.projectEvidenced.join(', ')}.`);
  }
  if (roleEval.assessedMatched.length > 0) {
    strengths.push(
      `Assessed knowledge in: ${roleEval.assessedMatched.join(', ')} (Role citations: ${roleEval.evidenceCitations.join('; ') || 'recorded'}).`
    );
  }
  if (roleEval.interviewObserved.length > 0) {
    strengths.push(`Interview practice observed for: ${roleEval.interviewObserved.join(', ')}.`);
  }

  return {
    targetRole: roleEval.targetRole,
    classification: roleEval.classification,
    evidencePoints: roleEval.evidencePoints,
    claimedMatched: roleEval.claimedMatched,
    projectEvidenced: roleEval.projectEvidenced,
    assessedMatched: roleEval.assessedMatched,
    interviewObserved: roleEval.interviewObserved,
    learningOnlySkills: roleEval.learningOnlySkills,
    missingSkills: roleEval.missingSkills,
    learningTasksCompleted: snapshot.learningSignals.completedRoadmapTasks,
    assessmentAvgAccuracy: snapshot.assessmentSignals.avgAccuracy,
    mockInterviewAvgScore: snapshot.interviewSignals.avgMockScore,
    evidenceCitations: roleEval.evidenceCitations,
    strengths,
    gaps: roleEval.gaps,
    disclaimer: roleEval.disclaimer,
  };
}

// ==========================================
// Intelligent Next-Best-Action Engine (Backed by CareerSnapshot)
// ==========================================

export interface NextBestAction {
  key: string;
  priority: 'high' | 'medium' | 'preparation' | 'application' | 'revision';
  title: string;
  reason: string;
  supportingData: string;
  supportingEvidence?: string[];
  sourceModule?: string;
  path: string;
  cta: string;
}

export async function getNextBestActions(userId: string): Promise<NextBestAction[]> {
  const snapshot = await getCareerSnapshot(userId);
  return snapshot.recommendedNextActions;
}

export async function setNextBestActionState(
  userId: string,
  actionKey: string,
  status: 'completed' | 'dismissed'
): Promise<void> {
  const db = getAsyncDb();
  const now = new Date().toISOString();
  await db.run(
    `INSERT INTO next_best_actions_state (id, user_id, action_key, status, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(user_id, action_key) DO UPDATE SET status = excluded.status, updated_at = excluded.updated_at`,
    crypto.randomUUID(),
    userId,
    actionKey,
    status,
    now
  );
  await invalidateCareerSnapshotAsync(userId, 'next_action_state_updated');
}

// ==========================================
// Career Roadmap Evolution (Feature H)
// ==========================================

export async function evolveRoadmapForNewRole(
  userId: string,
  roadmapId: string,
  newTargetRole: string
): Promise<LearningRoadmap | null> {
  const existing = await getLearningRoadmap(userId, roadmapId);
  if (!existing) return null;

  const profile = await getCareerProfile(userId);
  const userSkills = collectUserSkillSet(profile);
  const newRoleSkills = ROLE_SKILL_BENCHMARKS[newTargetRole] ?? [newTargetRole];

  const existingGapMap = new Map(existing.skillGaps.map((g) => [g.skill.toLowerCase(), g]));
  const updatedGaps: SkillGapItem[] = [];

  for (const skill of newRoleSkills) {
    const prev = existingGapMap.get(skill.toLowerCase());
    if (prev) {
      updatedGaps.push(prev);
    } else if (!userSkills.has(skill.toLowerCase())) {
      updatedGaps.push({
        skill,
        priority: 'critical',
        currentProficiency: 'not_started',
        hasInProfile: false,
        demonstratedInAssessments: false,
      });
    }
  }

  // Preserve all completed tasks from existing roadmap!
  const completedTasks: RoadmapTask[] = existing.weeks
    .flatMap((w) => w.tasks)
    .filter((t) => t.completed);

  const existingTaskSkills = new Set(
    existing.weeks.flatMap((w) => w.tasks).map((t) => t.skill.toLowerCase())
  );

  const newTasks: RoadmapTask[] = [];
  for (const gap of updatedGaps) {
    if (!existingTaskSkills.has(gap.skill.toLowerCase())) {
      newTasks.push(
        {
          id: crypto.randomUUID(),
          title: `Learn ${gap.skill} fundamentals for ${newTargetRole}`,
          type: 'revision',
          skill: gap.skill,
          estimatedHours: 3,
          resourceTip: `Focus on how ${gap.skill} is applied in ${newTargetRole} workflows.`,
          completed: false,
        },
        {
          id: crypto.randomUUID(),
          title: `Build a practical ${gap.skill} exercise`,
          type: 'exercise',
          skill: gap.skill,
          estimatedHours: 4,
          resourceTip: `Apply ${gap.skill} to a realistic dataset or problem.`,
          completed: false,
        }
      );
    }
  }

  // Keep existing incomplete tasks that are still relevant + new tasks
  const relevantIncomplete = existing.weeks
    .flatMap((w) => w.tasks)
    .filter(
      (t) =>
        !t.completed &&
        newRoleSkills.some((rs) => rs.toLowerCase() === t.skill.toLowerCase())
    );

  const evolvedWeeks = [];
  if (completedTasks.length > 0) {
    evolvedWeeks.push({
      weekNumber: 1,
      theme: 'Completed Transferable Foundations (Preserved)',
      tasks: completedTasks,
    });
  }

  const remaining = [...relevantIncomplete, ...newTasks];
  let weekNum = evolvedWeeks.length + 1;
  for (let i = 0; i < remaining.length; i += 3) {
    const slice = remaining.slice(i, i + 3);
    evolvedWeeks.push({
      weekNumber: weekNum++,
      theme: `Transition to ${newTargetRole}: ${Array.from(new Set(slice.map((t) => t.skill))).join(' & ')}`,
      tasks: slice,
    });
  }

  const now = new Date().toISOString();
  const newTitle = `${newTargetRole} Evolved Roadmap`;
  const db = getAsyncDb();
  await db.run(
    `UPDATE learning_roadmaps
     SET title = ?, skill_gaps_json = ?, weeks_json = ?, updated_at = ?
     WHERE id = ? AND user_id = ?`,
    newTitle,
    JSON.stringify(updatedGaps),
    JSON.stringify(evolvedWeeks),
    now,
    roadmapId,
    userId
  );

  await invalidateCareerSnapshotAsync(userId, 'roadmap_evolved');
  return getLearningRoadmap(userId, roadmapId);
}

// ==========================================
// Career Goals & Milestones (Feature K)
// ==========================================

export interface GoalMilestone {
  id: string;
  title: string;
  completed: boolean;
}

export interface CareerGoal {
  id: string;
  userId: string;
  title: string;
  targetRole: string;
  targetDate: string;
  milestones: GoalMilestone[];
  status: 'active' | 'completed';
  progressPercentage: number;
  createdAt: string;
  updatedAt: string;
}

function mapGoalRow(row: Record<string, unknown>): CareerGoal {
  const milestones = JSON.parse(String(row.milestones_json || '[]')) as GoalMilestone[];
  const done = milestones.filter((m) => m.completed).length;
  const progressPercentage =
    milestones.length > 0 ? Math.round((done / milestones.length) * 100) : 0;

  return {
    id: String(row.id),
    userId: String(row.user_id),
    title: String(row.title),
    targetRole: String(row.target_role || ''),
    targetDate: String(row.target_date || ''),
    milestones,
    status: row.status as 'active' | 'completed',
    progressPercentage,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export async function listCareerGoals(userId: string): Promise<CareerGoal[]> {
  const db = getAsyncDb();
  const rows = await db.all<Record<string, unknown>>(
    'SELECT * FROM career_goals WHERE user_id = ? ORDER BY created_at DESC',
    userId
  );
  return rows.map(mapGoalRow);
}

export async function createCareerGoal(
  userId: string,
  input: { title: string; targetRole?: string; targetDate?: string; milestones?: string[] }
): Promise<CareerGoal> {
  const db = getAsyncDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const milestones: GoalMilestone[] = (input.milestones ?? [])
    .map((m) => m.trim())
    .filter(Boolean)
    .map((m) => ({ id: crypto.randomUUID(), title: m, completed: false }));

  await db.run(
    `INSERT INTO career_goals (id, user_id, title, target_role, target_date, milestones_json, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
    id,
    userId,
    input.title.trim(),
    (input.targetRole ?? '').trim(),
    input.targetDate ?? '',
    JSON.stringify(milestones),
    now,
    now
  );

  await invalidateCareerSnapshotAsync(userId, 'career_goal_created');
  return (await listCareerGoals(userId)).find((g) => g.id === id)!;
}

export async function toggleGoalMilestone(
  userId: string,
  goalId: string,
  milestoneId: string,
  completed: boolean
): Promise<CareerGoal | null> {
  const goal = (await listCareerGoals(userId)).find((g) => g.id === goalId);
  if (!goal) return null;

  const updated = goal.milestones.map((m) =>
    m.id === milestoneId ? { ...m, completed } : m
  );
  const allDone = updated.length > 0 && updated.every((m) => m.completed);
  const now = new Date().toISOString();
  const db = getAsyncDb();

  await db.run(
    'UPDATE career_goals SET milestones_json = ?, status = ?, updated_at = ? WHERE id = ? AND user_id = ?',
    JSON.stringify(updated),
    allDone ? 'completed' : 'active',
    now,
    goalId,
    userId
  );

  await invalidateCareerSnapshotAsync(userId, 'career_goal_updated');
  return (await listCareerGoals(userId)).find((g) => g.id === goalId) ?? null;
}

export async function deleteCareerGoal(userId: string, goalId: string): Promise<boolean> {
  const db = getAsyncDb();
  const res = await db.run('DELETE FROM career_goals WHERE id = ? AND user_id = ?', goalId, userId);
  if (res.changes > 0) await invalidateCareerSnapshotAsync(userId, 'career_goal_deleted');
  return res.changes > 0;
}

// ==========================================
// Career Growth Reports (Feature I)
// ==========================================

export async function generateCareerGrowthReport(
  userId: string,
  period: AnalyticsPeriod = '30d',
  startDate?: string,
  endDate?: string
) {
  const profile = await getCareerProfile(userId);
  const analytics = await getComprehensiveCareerAnalytics(userId, period, startDate, endDate);
  const actions = await getNextBestActions(userId);
  const goals = await listCareerGoals(userId);
  const topRole = goals[0]?.targetRole || Object.keys(ROLE_SKILL_BENCHMARKS)[0];
  const readiness = await evaluateRoleReadiness(userId, topRole);

  const lines: string[] = [
    `# Careerly Growth Report (${period.toUpperCase()})`,
    `Generated on: ${new Date().toLocaleDateString('en-IN')}`,
    `Candidate: ${profile.personalInfo.fullName || 'User'}`,
    '',
    '## 1. Career Profile Summary',
    `- Profile Completion: ${profile.completion.percentage}%`,
    `- Career Stage: ${profile.careerStage}`,
    `- Projects Recorded: ${profile.projects.length}`,
    `- Work Experience Records: ${profile.workExperience.length}`,
    '',
    '## 2. Activity & Preparation Summary',
    `- Jobs Discovered: ${analytics.overview.jobsDiscovered}`,
    `- Jobs Saved: ${analytics.overview.jobsSaved}`,
    `- Applications Submitted: ${analytics.overview.applicationsSubmitted}`,
    `- Learning Tasks Completed: ${analytics.overview.learningActivitiesCompleted}`,
    `- Assessments Completed: ${analytics.overview.assessmentsCompleted} (Avg Accuracy: ${analytics.preparation.avgAssessmentAccuracy ?? 'N/A'}%)`,
    `- Mock Interviews Avg Score: ${analytics.preparation.avgMockScore ?? 'N/A'}`,
    `- Resume Versions Created: ${analytics.preparation.resumeVersionsCount}`,
    '',
    `## 3. Role Readiness (${readiness.targetRole})`,
    `- Classification: **${readiness.classification}**`,
    `- Claimed Matched Skills: ${readiness.claimedMatched.join(', ') || 'None'}`,
    `- Missing Skills: ${readiness.missingSkills.join(', ') || 'None'}`,
    `- Note: ${readiness.disclaimer}`,
    '',
    '## 4. Top Recommended Next Actions',
    ...actions.map((a) => `- [${a.priority.toUpperCase()}] **${a.title}** — ${a.reason}`),
  ];

  return {
    markdown: lines.join('\n'),
    filename: `careerly-growth-report-${period}.md`,
    summary: { analytics, readiness, actions, goals },
  };
}

// ==========================================
// Analytics Privacy Preferences (Feature M)
// ==========================================

export async function getAnalyticsPrivacy(userId: string) {
  const db = getAsyncDb();
  const row = await db.get<{ include_in_trends: number; default_period: string; updated_at: string }>(
    'SELECT * FROM analytics_preferences WHERE user_id = ?',
    userId
  );

  if (!row) {
    return { includeInTrends: true, defaultPeriod: '30d', updatedAt: new Date().toISOString() };
  }
  return {
    includeInTrends: row.include_in_trends === 1,
    defaultPeriod: row.default_period,
    updatedAt: row.updated_at,
  };
}

export async function updateAnalyticsPrivacy(
  userId: string,
  input: { includeInTrends: boolean; defaultPeriod: string }
) {
  const db = getAsyncDb();
  const now = new Date().toISOString();
  await db.run(
    `INSERT INTO analytics_preferences (user_id, include_in_trends, default_period, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       include_in_trends = excluded.include_in_trends,
       default_period = excluded.default_period,
       updated_at = excluded.updated_at`,
    userId,
    input.includeInTrends ? 1 : 0,
    input.defaultPeriod,
    now
  );
  return getAnalyticsPrivacy(userId);
}
