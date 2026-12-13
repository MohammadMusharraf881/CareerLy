import crypto from 'node:crypto';
import { getAsyncDb } from '../db/dbAdapter.js';
import type {
  CareerProfileData,
  ExtractedJobRequirements,
  JobFitAnalysis,
  JobStatus,
  TargetJob,
} from '../types/index.js';
import { getCareerProfile } from './profileService.js';
import { getJobPreferences } from './jobMatchingService.js';
import {
  collectNormalizedUserSkillSet,
  evaluateUnifiedJobMatch,
} from './jobMatchingCore.js';
import { KNOWN_TECH_SKILLS } from './skillNormalization.js';
import { invalidateCareerSnapshotAsync } from './snapshotInvalidation.js';
import type { JobPreferences, WorkArrangement } from '../types/index.js';

const EMPTY_PREFS: JobPreferences = {
  userId: '',
  targetRoles: [],
  preferredIndustries: [],
  preferredLocations: [],
  minSalaryLpa: null,
  preferredArrangements: [],
  preferredEmploymentTypes: [],
  noticePeriod: '',
  immediateJoiner: false,
  careerGoals: '',
  updatedAt: '',
};

export function extractJobRequirements(description: string): ExtractedJobRequirements {
  const lower = description.toLowerCase();
  const lines = description
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const requiredSkills: string[] = [];
  const preferredSkills: string[] = [];

  for (const skill of KNOWN_TECH_SKILLS) {
    const escaped = skill.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i');
    if (!regex.test(lower)) continue;

    // Check if skill appears primarily in a "preferred / nice to have / good to have" context
    const isPreferredOnly = lines.some((line) => {
      const l = line.toLowerCase();
      return (
        (l.includes('preferred') || l.includes('nice to have') || l.includes('good to have') || l.includes('bonus')) &&
        regex.test(l)
      );
    }) && !lines.some((line) => {
      const l = line.toLowerCase();
      return !l.includes('preferred') && !l.includes('nice to have') && !l.includes('good to have') && regex.test(l);
    });

    if (isPreferredOnly) {
      preferredSkills.push(skill);
    } else {
      requiredSkills.push(skill);
    }
  }

  let experienceLevel = 'Not specified';
  const expMatch = description.match(/(\d+\s*[-–to]+\s*\d+|\d+\+?)\s*years?\s*(?:of\s+)?experience/i);
  if (expMatch) {
    experienceLevel = `${expMatch[1]} years`;
  } else if (/\b(fresher|entry[\s-]?level|graduate|intern(?:ship)?|0-1\s*years?)\b/i.test(lower)) {
    experienceLevel = 'Fresher / Entry-level (0–1 years)';
  } else if (/\b(senior|lead|staff|principal)\b/i.test(lower)) {
    experienceLevel = 'Senior / Lead';
  }

  const keyResponsibilities = lines
    .filter((l) => /^[•\-*▪◦–]\s+/.test(l) || l.length > 35)
    .map((l) => l.replace(/^[•\-*▪◦–]\s+/, '').trim())
    .filter((l) => l.length >= 20 && l.length <= 220)
    .slice(0, 6);

  const domainKeywords: string[] = [];
  const domainChecks = [
    'Analytics', 'Backend', 'Frontend', 'Full Stack', 'Cloud', 'Data Science',
    'Machine Learning', 'FinTech', 'E-commerce', 'SaaS', 'Testing', 'DevOps', 'Mobile',
  ];
  for (const kw of domainChecks) {
    if (lower.includes(kw.toLowerCase())) domainKeywords.push(kw);
  }

  return {
    requiredSkills,
    preferredSkills,
    experienceLevel,
    keyResponsibilities,
    domainKeywords,
  };
}

export function collectUserSkillSet(profile: CareerProfileData): Set<string> {
  return collectNormalizedUserSkillSet(profile);
}

export function computeJobFit(
  profile: CareerProfileData,
  reqs: ExtractedJobRequirements,
  context?: {
    title?: string;
    location?: string;
    workArrangement?: WorkArrangement;
    experienceLevel?: string;
    educationRequirements?: string;
    preferences?: JobPreferences;
  }
): JobFitAnalysis {
  return evaluateUnifiedJobMatch(profile, context?.preferences ?? EMPTY_PREFS, {
    title: context?.title ?? '',
    location: context?.location ?? '',
    workArrangement: context?.workArrangement,
    experienceLevel: context?.experienceLevel ?? reqs.experienceLevel,
    educationRequirements: context?.educationRequirements,
    requirements: reqs,
  }).fitAnalysis;
}

function mapJobRow(
  row: {
    id: string;
    user_id: string;
    title: string;
    company: string;
    location: string;
    description: string;
    extracted_requirements_json: string;
    status: string;
    discovered_job_id?: string | null;
    created_at: string;
    updated_at: string;
    disc_work_arrangement?: string | null;
    disc_experience_level?: string | null;
    disc_education_requirements?: string | null;
    disc_location?: string | null;
  },
  profile: CareerProfileData,
  preferences: JobPreferences
): TargetJob {
  const extractedRequirements = JSON.parse(
    row.extracted_requirements_json
  ) as ExtractedJobRequirements;
  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    company: row.company,
    location: row.location,
    description: row.description,
    extractedRequirements,
    fitAnalysis: computeJobFit(profile, extractedRequirements, {
      title: row.title,
      location: row.disc_location ?? row.location,
      workArrangement: (row.disc_work_arrangement as WorkArrangement) || undefined,
      experienceLevel: row.disc_experience_level ?? extractedRequirements.experienceLevel,
      educationRequirements: row.disc_education_requirements ?? undefined,
      preferences,
    }),
    status: row.status as JobStatus,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function createTargetJob(
  userId: string,
  input: { title: string; company?: string; location?: string; description: string }
): Promise<TargetJob> {
  const db = getAsyncDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const extractedRequirements = extractJobRequirements(input.description);

  await db.run(
    `INSERT INTO target_jobs (id, user_id, title, company, location, description, extracted_requirements_json, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'saved', ?, ?)`,
    id,
    userId,
    input.title.trim(),
    (input.company ?? '').trim(),
    (input.location ?? '').trim(),
    input.description.trim(),
    JSON.stringify(extractedRequirements),
    now,
    now
  );

  await db.run(
    `INSERT INTO application_status_history (id, user_id, target_job_id, from_status, to_status, changed_at)
     VALUES (?, ?, ?, NULL, 'saved', ?)`,
    crypto.randomUUID(),
    userId,
    id,
    now
  );

  await invalidateCareerSnapshotAsync(userId, 'target_job_created');
  return (await getTargetJob(userId, id))!;
}

export async function listTargetJobs(userId: string): Promise<TargetJob[]> {
  const db = getAsyncDb();
  const profile = await getCareerProfile(userId);
  const preferences = await getJobPreferences(userId);
  const rows = await db.all<{
    id: string;
    user_id: string;
    title: string;
    company: string;
    location: string;
    description: string;
    extracted_requirements_json: string;
    status: string;
    discovered_job_id?: string | null;
    created_at: string;
    updated_at: string;
    disc_work_arrangement?: string | null;
    disc_experience_level?: string | null;
    disc_education_requirements?: string | null;
    disc_location?: string | null;
  }>(
    `SELECT tj.*, dj.work_arrangement AS disc_work_arrangement,
            dj.experience_level AS disc_experience_level,
            dj.education_requirements AS disc_education_requirements,
            dj.location AS disc_location
     FROM target_jobs tj
     LEFT JOIN discovered_jobs dj ON dj.id = tj.discovered_job_id
     WHERE tj.user_id = ?
     ORDER BY tj.updated_at DESC`,
    userId
  );

  return rows.map((r) => mapJobRow(r, profile, preferences));
}

export async function getTargetJob(userId: string, jobId: string): Promise<TargetJob | null> {
  const db = getAsyncDb();
  const row = await db.get<{
    id: string;
    user_id: string;
    title: string;
    company: string;
    location: string;
    description: string;
    extracted_requirements_json: string;
    status: string;
    discovered_job_id?: string | null;
    created_at: string;
    updated_at: string;
    disc_work_arrangement?: string | null;
    disc_experience_level?: string | null;
    disc_education_requirements?: string | null;
    disc_location?: string | null;
  }>(
    `SELECT tj.*, dj.work_arrangement AS disc_work_arrangement,
            dj.experience_level AS disc_experience_level,
            dj.education_requirements AS disc_education_requirements,
            dj.location AS disc_location
     FROM target_jobs tj
     LEFT JOIN discovered_jobs dj ON dj.id = tj.discovered_job_id
     WHERE tj.id = ? AND tj.user_id = ?`,
    jobId,
    userId
  );
  if (!row) return null;
  const profile = await getCareerProfile(userId);
  const preferences = await getJobPreferences(userId);
  return mapJobRow(row, profile, preferences);
}

export async function updateTargetJobStatus(
  userId: string,
  jobId: string,
  status: JobStatus
): Promise<TargetJob | null> {
  const db = getAsyncDb();
  const prev = await db.get<{ status: string }>(
    'SELECT status FROM target_jobs WHERE id = ? AND user_id = ?',
    jobId,
    userId
  );
  if (!prev) return null;

  const now = new Date().toISOString();
  await db.run(
    'UPDATE target_jobs SET status = ?, updated_at = ? WHERE id = ? AND user_id = ?',
    status,
    now,
    jobId,
    userId
  );
  if (prev.status !== status) {
    await db.run(
      `INSERT INTO application_status_history (id, user_id, target_job_id, from_status, to_status, changed_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      crypto.randomUUID(),
      userId,
      jobId,
      prev.status,
      status,
      now
    );
  }
  await invalidateCareerSnapshotAsync(userId, 'target_job_status_updated');
  return getTargetJob(userId, jobId);
}

export async function deleteTargetJob(userId: string, jobId: string): Promise<boolean> {
  const db = getAsyncDb();
  const res = await db.run('DELETE FROM target_jobs WHERE id = ? AND user_id = ?', jobId, userId);
  if (res.changes > 0) {
    await invalidateCareerSnapshotAsync(userId, 'target_job_deleted');
  }
  return res.changes > 0;
}
