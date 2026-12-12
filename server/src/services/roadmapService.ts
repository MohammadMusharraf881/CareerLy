import crypto from 'node:crypto';
import { getDb } from '../db/database.js';
import type {
  LearningRoadmap,
  RoadmapTask,
  RoadmapWeek,
  SkillGapItem,
  SkillProficiency,
} from '../types/index.js';
import { getCareerProfile } from './profileService.js';
import { collectUserSkillSet, getTargetJob } from './jobService.js';
import { invalidateCareerSnapshot } from './snapshotInvalidation.js';
import { getCareerSnapshot } from './careerSnapshotService.js';
import { normalizeSkillKey } from './skillNormalization.js';

function buildTasksForSkill(skill: string, priority: 'critical' | 'optional'): RoadmapTask[] {
  const s = skill;
  const tasks: RoadmapTask[] = [
    {
      id: crypto.randomUUID(),
      title: `Revise core ${s} concepts and fundamentals`,
      type: 'revision',
      skill: s,
      estimatedHours: priority === 'critical' ? 3 : 2,
      resourceTip: `Review official ${s} documentation and write concise summary notes.`,
      completed: false,
    },
    {
      id: crypto.randomUUID(),
      title: `Complete a hands-on ${s} practical exercise`,
      type: 'exercise',
      skill: s,
      estimatedHours: priority === 'critical' ? 4 : 2,
      resourceTip: `Solve 5–8 applied problems using ${s} to build muscle memory.`,
      completed: false,
    },
  ];

  if (priority === 'critical') {
    tasks.push({
      id: crypto.randomUUID(),
      title: `Build a small portfolio artifact or mini-project using ${s}`,
      type: 'project',
      skill: s,
      estimatedHours: 5,
      resourceTip: `Document the problem, your approach, and results so you can discuss it in interviews.`,
      completed: false,
    });
  }

  return tasks;
}

function computeProgress(weeks: RoadmapWeek[]): number {
  const allTasks = weeks.flatMap((w) => w.tasks);
  if (allTasks.length === 0) return 0;
  const done = allTasks.filter((t) => t.completed).length;
  return Math.round((done / allTasks.length) * 100);
}

function mapRoadmapRow(row: {
  id: string;
  user_id: string;
  target_job_id: string | null;
  title: string;
  target_date: string;
  hours_per_week: number;
  skill_gaps_json: string;
  weeks_json: string;
  created_at: string;
  updated_at: string;
}): LearningRoadmap {
  const skillGaps = JSON.parse(row.skill_gaps_json) as SkillGapItem[];
  const weeks = JSON.parse(row.weeks_json) as RoadmapWeek[];
  return {
    id: row.id,
    userId: row.user_id,
    targetJobId: row.target_job_id,
    title: row.title,
    targetDate: row.target_date,
    hoursPerWeek: row.hours_per_week,
    skillGaps,
    weeks,
    progressPercentage: computeProgress(weeks),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function generateLearningRoadmap(
  userId: string,
  input: {
    targetJobId?: string | null;
    title?: string;
    customSkills?: string[];
    targetDate?: string;
    hoursPerWeek?: number;
    includeAssessmentWeaknesses?: boolean;
  }
): Promise<LearningRoadmap> {
  const snapshot = await getCareerSnapshot(userId);
  const profile = getCareerProfile(userId);
  const userSkills = collectUserSkillSet(profile);
  const job = input.targetJobId ? getTargetJob(userId, input.targetJobId) : null;
  const skillsByNorm = new Map(snapshot.skillsOverview.map((s) => [s.normalizedSkill, s]));

  const seenNorm = new Set<string>();
  const criticalSkills: string[] = [];
  const pushUniqueCritical = (raw: string) => {
    const trimmed = raw.trim();
    const norm = normalizeSkillKey(trimmed);
    if (!trimmed || !norm || seenNorm.has(norm)) return;
    seenNorm.add(norm);
    criticalSkills.push(trimmed);
  };

  if (job) {
    job.fitAnalysis.missingCriticalSkills.forEach(pushUniqueCritical);
  } else if ((input.customSkills ?? []).filter(Boolean).length > 0) {
    (input.customSkills ?? []).forEach(pushUniqueCritical);
  } else {
    snapshot.targetJobsSummary.recurringMissingSkills.slice(0, 4).forEach((s) => pushUniqueCritical(s.skill));
  }

  // Merge unresolved weak assessment topics into personalized skill gaps (no duplicate normalized skills)
  if (input.includeAssessmentWeaknesses !== false) {
    for (const wt of snapshot.assessmentSignals.weakTopics.slice(0, 2)) {
      if ((wt.latestAccuracy ?? 0) < 70) {
        pushUniqueCritical(wt.topic);
      }
    }
  }

  const optionalSkills: string[] = [];
  if (job) {
    for (const s of job.fitAnalysis.missingOptionalSkills) {
      const norm = normalizeSkillKey(s);
      if (!norm || seenNorm.has(norm)) continue;
      seenNorm.add(norm);
      optionalSkills.push(s);
    }
  }

  const skillGaps: SkillGapItem[] = [];
  const buildGapEntry = (skill: string, priority: 'critical' | 'optional'): SkillGapItem => {
    const norm = normalizeSkillKey(skill);
    const ev = skillsByNorm.get(norm);
    const hasInProfile = Boolean(ev?.claimed || ev?.projectEvidenced || userSkills.has(norm));
    const demonstratedInAssessments = Boolean(
      ev?.assessed && (ev.latestAssessmentAccuracy ?? 0) >= 70 && !ev.needsReview
    );
    // Learning completion alone never elevates proficiency to good/strong
    const currentProficiency: SkillProficiency = demonstratedInAssessments
      ? 'intermediate'
      : hasInProfile
        ? 'beginner'
        : 'not_started';

    return {
      skill,
      priority,
      currentProficiency,
      hasInProfile,
      demonstratedInAssessments,
    };
  };

  for (const s of criticalSkills) {
    skillGaps.push(buildGapEntry(s, 'critical'));
  }
  for (const s of optionalSkills) {
    skillGaps.push(buildGapEntry(s, 'optional'));
  }

  // Fallback if user has 100% skill match on JD -> focus on interview readiness & portfolio depth
  const allTasks: RoadmapTask[] = [];
  if (skillGaps.length === 0) {
    const focusSkills = job?.fitAnalysis.matchedSkills.slice(0, 3) ?? ['Problem Solving', 'System Design'];
    for (const fs of focusSkills) {
      allTasks.push({
        id: crypto.randomUUID(),
        title: `Deepen ${fs} with advanced interview scenarios`,
        type: 'interview_prep',
        skill: fs,
        estimatedHours: 3,
        resourceTip: `Practice explaining trade-offs and edge cases in ${fs}.`,
        completed: false,
      });
    }
  } else {
    for (const gap of skillGaps) {
      allTasks.push(...buildTasksForSkill(gap.skill, gap.priority));
    }
    allTasks.push({
      id: crypto.randomUUID(),
      title: 'Prepare project & skill-gap interview talking points',
      type: 'interview_prep',
      skill: skillGaps[0].skill,
      estimatedHours: 2,
      resourceTip: 'Use the Interview Prep module to practice explaining your new work.',
      completed: false,
    });
  }

  const hoursPerWeek = Math.max(2, Math.min(40, input.hoursPerWeek ?? 8));
  const weeks: RoadmapWeek[] = [];
  let currentWeekTasks: RoadmapTask[] = [];
  let currentHours = 0;
  let weekNum = 1;

  for (const task of allTasks) {
    if (currentWeekTasks.length > 0 && currentHours + task.estimatedHours > hoursPerWeek) {
      weeks.push({
        weekNumber: weekNum,
        theme: `Focus: ${Array.from(new Set(currentWeekTasks.map((t) => t.skill))).slice(0, 2).join(' & ')}`,
        tasks: currentWeekTasks,
      });
      weekNum++;
      currentWeekTasks = [];
      currentHours = 0;
    }
    currentWeekTasks.push(task);
    currentHours += task.estimatedHours;
  }
  if (currentWeekTasks.length > 0) {
    weeks.push({
      weekNumber: weekNum,
      theme: `Focus: ${Array.from(new Set(currentWeekTasks.map((t) => t.skill))).slice(0, 2).join(' & ')}`,
      tasks: currentWeekTasks,
    });
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const title =
    input.title?.trim() ||
    (job ? `${job.title} Preparation Roadmap` : 'Personalized Skill Development Roadmap');

  const db = getDb();
  db.prepare(
    `INSERT INTO learning_roadmaps (
      id, user_id, target_job_id, title, target_date, hours_per_week, skill_gaps_json, weeks_json, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    userId,
    job?.id ?? null,
    title,
    input.targetDate ?? '',
    hoursPerWeek,
    JSON.stringify(skillGaps),
    JSON.stringify(weeks),
    now,
    now
  );

  invalidateCareerSnapshot(userId, 'roadmap_created');
  return getLearningRoadmap(userId, id)!;
}

export function listLearningRoadmaps(userId: string): LearningRoadmap[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM learning_roadmaps WHERE user_id = ? ORDER BY updated_at DESC')
    .all(userId) as Array<{
    id: string;
    user_id: string;
    target_job_id: string | null;
    title: string;
    target_date: string;
    hours_per_week: number;
    skill_gaps_json: string;
    weeks_json: string;
    created_at: string;
    updated_at: string;
  }>;
  return rows.map(mapRoadmapRow);
}

export function getLearningRoadmap(userId: string, roadmapId: string): LearningRoadmap | null {
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM learning_roadmaps WHERE id = ? AND user_id = ?')
    .get(roadmapId, userId) as
    | {
        id: string;
        user_id: string;
        target_job_id: string | null;
        title: string;
        target_date: string;
        hours_per_week: number;
        skill_gaps_json: string;
        weeks_json: string;
        created_at: string;
        updated_at: string;
      }
    | undefined;
  return row ? mapRoadmapRow(row) : null;
}

export function toggleRoadmapTask(
  userId: string,
  roadmapId: string,
  taskId: string,
  completed: boolean
): LearningRoadmap | null {
  const roadmap = getLearningRoadmap(userId, roadmapId);
  if (!roadmap) return null;

  const now = new Date().toISOString();
  let found = false;
  for (const week of roadmap.weeks) {
    for (const task of week.tasks) {
      if (task.id === taskId) {
        task.completed = completed;
        task.completedAt = completed ? now : undefined;
        found = true;
      }
    }
  }
  if (!found) return null;

  const db = getDb();
  db.prepare('UPDATE learning_roadmaps SET weeks_json = ?, updated_at = ? WHERE id = ? AND user_id = ?').run(
    JSON.stringify(roadmap.weeks),
    now,
    roadmapId,
    userId
  );

  invalidateCareerSnapshot(userId, 'roadmap_task_toggled');
  return getLearningRoadmap(userId, roadmapId);
}

export function updateSkillProficiency(
  userId: string,
  roadmapId: string,
  skill: string,
  proficiency: SkillProficiency
): LearningRoadmap | null {
  const roadmap = getLearningRoadmap(userId, roadmapId);
  if (!roadmap) return null;

  const gap = roadmap.skillGaps.find((g) => g.skill.toLowerCase() === skill.toLowerCase());
  if (!gap) return null;
  gap.currentProficiency = proficiency;

  const now = new Date().toISOString();
  const db = getDb();
  db.prepare(
    'UPDATE learning_roadmaps SET skill_gaps_json = ?, updated_at = ? WHERE id = ? AND user_id = ?'
  ).run(JSON.stringify(roadmap.skillGaps), now, roadmapId, userId);

  invalidateCareerSnapshot(userId, 'roadmap_proficiency_updated');
  return getLearningRoadmap(userId, roadmapId);
}

export function updateRoadmapTargetDate(
  userId: string,
  roadmapId: string,
  targetDate: string
): LearningRoadmap | null {
  const db = getDb();
  const now = new Date().toISOString();
  const res = db
    .prepare('UPDATE learning_roadmaps SET target_date = ?, updated_at = ? WHERE id = ? AND user_id = ?')
    .run(targetDate, now, roadmapId, userId);
  if (res.changes === 0) return null;
  return getLearningRoadmap(userId, roadmapId);
}

export function deleteLearningRoadmap(userId: string, roadmapId: string): boolean {
  const db = getDb();
  const res = db
    .prepare('DELETE FROM learning_roadmaps WHERE id = ? AND user_id = ?')
    .run(roadmapId, userId);
  if (res.changes > 0) invalidateCareerSnapshot(userId, 'roadmap_deleted');
  return res.changes > 0;
}
