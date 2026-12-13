import { getAsyncDb } from '../db/dbAdapter.js';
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
import { invalidateCareerSnapshotAsync } from './snapshotInvalidation.js';

export async function getJobPreferences(userId: string): Promise<JobPreferences> {
  const db = getAsyncDb();
  const row = await db.get<Record<string, unknown>>(
    'SELECT * FROM job_preferences WHERE user_id = ?',
    userId
  );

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

export async function saveJobPreferences(
  userId: string,
  input: Omit<JobPreferences, 'userId' | 'updatedAt'>
): Promise<JobPreferences> {
  const db = getAsyncDb();
  const now = new Date().toISOString();
  await db.run(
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
      updated_at = excluded.updated_at`,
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

  await invalidateCareerSnapshotAsync(userId, 'job_preferences_updated');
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

export async function attachMatchAndSavedState(userId: string, jobs: DiscoveredJob[]): Promise<DiscoveredJob[]> {
  const profile = await getCareerProfile(userId);
  const prefs = await getJobPreferences(userId);
  const db = getAsyncDb();

  const savedRows = await db.all<{ id: string; discovered_job_id: string }>(
    'SELECT id, discovered_job_id FROM target_jobs WHERE user_id = ? AND discovered_job_id IS NOT NULL',
    userId
  );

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

export async function getPersonalizedRecommendations(userId: string) {
  const { jobs } = await searchDiscoveredJobs({ limit: 50, includeExpired: false });
  const enriched = (await attachMatchAndSavedState(userId, jobs)).sort(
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
