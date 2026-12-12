import { getDb } from '../db/database.js';
import type {
  AdvancedJobMatch,
  CareerProfileData,
  DiscoveredJob,
  EmploymentType,
  JobPreferences,
  MatchClassification,
  ReadinessGuidance,
  WorkArrangement,
} from '../types/index.js';
import { getCareerProfile } from './profileService.js';
import { evaluateUnifiedJobMatch } from './jobMatchingCore.js';
import { searchDiscoveredJobs } from './jobDiscoveryService.js';
import { invalidateCareerSnapshot } from './snapshotInvalidation.js';

export function getJobPreferences(userId: string): JobPreferences {
  const db = getDb();
  const row = db.prepare('SELECT * FROM job_preferences WHERE user_id = ?').get(userId) as
    | Record<string, unknown>
    | undefined;

  if (!row) {
    return {
      userId,
      targetRoles: [],
      preferredIndustries: [],
      preferredLocations: [],
      minSalaryLpa: null,
      preferredArrangements: [],
      preferredEmploymentTypes: [],
      noticePeriod: '',
      immediateJoiner: false,
      careerGoals: '',
      updatedAt: new Date().toISOString(),
    };
  }

  return {
    userId: String(row.user_id),
    targetRoles: JSON.parse(String(row.target_roles_json || '[]')) as string[],
    preferredIndustries: JSON.parse(String(row.preferred_industries_json || '[]')) as string[],
    preferredLocations: JSON.parse(String(row.preferred_locations_json || '[]')) as string[],
    minSalaryLpa: row.min_salary_lpa !== null ? Number(row.min_salary_lpa) : null,
    preferredArrangements: JSON.parse(String(row.preferred_arrangements_json || '[]')) as WorkArrangement[],
    preferredEmploymentTypes: JSON.parse(String(row.preferred_employment_types_json || '[]')) as EmploymentType[],
    noticePeriod: String(row.notice_period || ''),
    immediateJoiner: Number(row.immediate_joiner) === 1,
    careerGoals: String(row.career_goals || ''),
    updatedAt: String(row.updated_at),
  };
}

export function saveJobPreferences(
  userId: string,
  input: Omit<JobPreferences, 'userId' | 'updatedAt'>
): JobPreferences {
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO job_preferences (
      user_id, target_roles_json, preferred_industries_json, preferred_locations_json,
      min_salary_lpa, preferred_arrangements_json, preferred_employment_types_json,
      notice_period, immediate_joiner, career_goals, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      target_roles_json = excluded.target_roles_json,
      preferred_industries_json = excluded.preferred_industries_json,
      preferred_locations_json = excluded.preferred_locations_json,
      min_salary_lpa = excluded.min_salary_lpa,
      preferred_arrangements_json = excluded.preferred_arrangements_json,
      preferred_employment_types_json = excluded.preferred_employment_types_json,
      notice_period = excluded.notice_period,
      immediate_joiner = excluded.immediate_joiner,
      career_goals = excluded.career_goals,
      updated_at = excluded.updated_at`
  ).run(
    userId,
    JSON.stringify(input.targetRoles ?? []),
    JSON.stringify(input.preferredIndustries ?? []),
    JSON.stringify(input.preferredLocations ?? []),
    input.minSalaryLpa ?? null,
    JSON.stringify(input.preferredArrangements ?? []),
    JSON.stringify(input.preferredEmploymentTypes ?? []),
    input.noticePeriod ?? '',
    input.immediateJoiner ? 1 : 0,
    input.careerGoals ?? '',
    now
  );

  invalidateCareerSnapshot(userId, 'job_preferences_updated');
  return getJobPreferences(userId);
}

export function evaluateAdvancedJobMatch(
  profile: CareerProfileData,
  prefs: JobPreferences,
  job: DiscoveredJob
): AdvancedJobMatch {
  return evaluateUnifiedJobMatch(profile, prefs, {
    title: job.title,
    location: job.location,
    workArrangement: job.workArrangement,
    experienceLevel: job.experienceLevel,
    educationRequirements: job.educationRequirements,
    requirements: job.extractedRequirements,
  }).advancedMatch;
}

export function attachMatchAndSavedState(userId: string, jobs: DiscoveredJob[]): DiscoveredJob[] {
  const profile = getCareerProfile(userId);
  const prefs = getJobPreferences(userId);
  const db = getDb();

  const savedRows = db
    .prepare('SELECT id, discovered_job_id FROM target_jobs WHERE user_id = ? AND discovered_job_id IS NOT NULL')
    .all(userId) as Array<{ id: string; discovered_job_id: string }>;

  const savedMap = new Map<string, string>();
  for (const r of savedRows) {
    savedMap.set(r.discovered_job_id, r.id);
  }

  return jobs.map((job) => ({
    ...job,
    isSaved: savedMap.has(job.id),
    savedTargetJobId: savedMap.get(job.id) ?? null,
    match: evaluateAdvancedJobMatch(profile, prefs, job),
  }));
}

export function getPersonalizedRecommendations(userId: string) {
  const { jobs } = searchDiscoveredJobs({ limit: 50, includeExpired: false });
  const enriched = attachMatchAndSavedState(userId, jobs).sort(
    (a, b) => (b.match?.score ?? 0) - (a.match?.score ?? 0)
  );

  const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;

  return {
    strongMatches: enriched.filter((j) => j.match?.recommendationCategory === 'strong_matches'),
    goodOpportunities: enriched.filter((j) => j.match?.recommendationCategory === 'good_opportunities'),
    stretchOpportunities: enriched.filter((j) => j.match?.recommendationCategory === 'stretch_opportunities'),
    requiresPreparation: enriched.filter((j) => j.match?.recommendationCategory === 'requires_preparation'),
    recentlyPosted: enriched.filter(
      (j) => j.publishedAt && new Date(j.publishedAt).getTime() >= sevenDaysAgo
    ),
    allRanked: enriched,
  };
}
