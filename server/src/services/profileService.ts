import { getAsyncDb } from '../db/dbAdapter.js';
import type { CareerProfileData, StoredCareerProfile } from '../types/index.js';
import { createEmptyProfile } from './authService.js';
import { calculateProfileCompletion } from './completionCalculator.js';
import { invalidateCareerSnapshotAsync } from './snapshotInvalidation.js';

function deduplicateStrings(items: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

function normalizeConfirmedProfile(data: CareerProfileData): CareerProfileData {
  const markSource = (s?: 'extracted' | 'confirmed' | 'manual') =>
    s === 'manual' ? 'manual' : 'confirmed';

  return {
    careerStage: data.careerStage || 'entry_level',
    personalInfo: {
      fullName: (data.personalInfo?.fullName ?? '').trim(),
      email: (data.personalInfo?.email ?? '').trim(),
      phone: (data.personalInfo?.phone ?? '').trim(),
      location: (data.personalInfo?.location ?? '').trim(),
      linkedinUrl: (data.personalInfo?.linkedinUrl ?? '').trim(),
      githubUrl: (data.personalInfo?.githubUrl ?? '').trim(),
      portfolioUrl: (data.personalInfo?.portfolioUrl ?? '').trim(),
      source: markSource(data.personalInfo?.source),
      needsReview: false,
    },
    professionalSummary: {
      summary: (data.professionalSummary?.summary ?? '').trim(),
      careerObjective: (data.professionalSummary?.careerObjective ?? '').trim(),
      source: markSource(data.professionalSummary?.source),
      needsReview: false,
    },
    education: (data.education ?? []).map((e) => ({
      ...e,
      institution: e.institution.trim(),
      degree: e.degree.trim(),
      specialization: (e.specialization ?? '').trim(),
      startYear: (e.startYear ?? '').trim(),
      graduationYear: (e.graduationYear ?? '').trim(),
      grade: (e.grade ?? '').trim(),
      source: markSource(e.source),
      needsReview: false,
    })),
    workExperience: (data.workExperience ?? []).map((w) => ({
      ...w,
      company: w.company.trim(),
      jobTitle: w.jobTitle.trim(),
      employmentType: (w.employmentType ?? '').trim(),
      startDate: (w.startDate ?? '').trim(),
      endDate: w.isCurrent ? 'Present' : (w.endDate ?? '').trim(),
      isCurrent: Boolean(w.isCurrent),
      responsibilities: (w.responsibilities ?? []).map((r) => r.trim()).filter(Boolean),
      achievements: (w.achievements ?? []).map((a) => a.trim()).filter(Boolean),
      source: markSource(w.source),
      needsReview: false,
    })),
    skills: {
      technical: deduplicateStrings(data.skills?.technical ?? []),
      languages: deduplicateStrings(data.skills?.languages ?? []),
      frameworks: deduplicateStrings(data.skills?.frameworks ?? []),
      databases: deduplicateStrings(data.skills?.databases ?? []),
      analyticalTools: deduplicateStrings(data.skills?.analyticalTools ?? []),
      soft: deduplicateStrings(data.skills?.soft ?? []),
      source: markSource(data.skills?.source),
      needsReview: false,
    },
    projects: (data.projects ?? []).map((p) => ({
      ...p,
      title: p.title.trim(),
      description: (p.description ?? '').trim(),
      technologies: deduplicateStrings(p.technologies ?? []),
      url: (p.url ?? '').trim(),
      contributions: (p.contributions ?? []).map((c) => c.trim()).filter(Boolean),
      source: markSource(p.source),
      needsReview: false,
    })),
    certifications: (data.certifications ?? []).map((c) => ({
      ...c,
      name: c.name.trim(),
      issuer: (c.issuer ?? '').trim(),
      issueDate: (c.issueDate ?? '').trim(),
      credentialUrl: (c.credentialUrl ?? '').trim(),
      source: markSource(c.source),
      needsReview: false,
    })),
    achievements: (data.achievements ?? []).map((a) => ({
      ...a,
      title: a.title.trim(),
      category: a.category || 'achievement',
      description: (a.description ?? '').trim(),
      source: markSource(a.source),
      needsReview: false,
    })),
  };
}

export async function getCareerProfile(userId: string): Promise<StoredCareerProfile> {
  const db = getAsyncDb();
  const row = await db.get<{
    user_id: string;
    career_stage: string;
    profile_json: string;
    created_at: string;
    updated_at: string;
  }>(
    'SELECT user_id, career_stage, profile_json, created_at, updated_at FROM career_profiles WHERE user_id = ?',
    userId
  );

  if (!row) {
    const user = await db.get<{ full_name: string; email: string }>(
      'SELECT full_name, email FROM users WHERE id = ?',
      userId
    );
    const empty = createEmptyProfile(user?.full_name ?? '', user?.email ?? '');
    const now = new Date().toISOString();
    await db.run(
      `INSERT INTO career_profiles (user_id, career_stage, profile_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?)`,
      userId,
      empty.careerStage,
      JSON.stringify(empty),
      now,
      now
    );

    return {
      ...empty,
      userId,
      createdAt: now,
      updatedAt: now,
      completion: calculateProfileCompletion(empty),
    };
  }

  const parsed = JSON.parse(row.profile_json) as CareerProfileData;
  return {
    ...parsed,
    userId: row.user_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    completion: calculateProfileCompletion(parsed),
  };
}

export async function saveCareerProfile(
  userId: string,
  profileData: CareerProfileData,
  markActiveResumeSaved = false
): Promise<StoredCareerProfile> {
  const db = getAsyncDb();
  const normalized = normalizeConfirmedProfile(profileData);
  const now = new Date().toISOString();

  const existing = await db.get<{ created_at: string }>(
    'SELECT created_at FROM career_profiles WHERE user_id = ?',
    userId
  );

  const createdAt = existing?.created_at ?? now;

  if (existing) {
    await db.run(
      `UPDATE career_profiles
       SET career_stage = ?, profile_json = ?, updated_at = ?
       WHERE user_id = ?`,
      normalized.careerStage,
      JSON.stringify(normalized),
      now,
      userId
    );
  } else {
    await db.run(
      `INSERT INTO career_profiles (user_id, career_stage, profile_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?)`,
      userId,
      normalized.careerStage,
      JSON.stringify(normalized),
      createdAt,
      now
    );
  }

  if (markActiveResumeSaved) {
    await db.run(
      `UPDATE resumes
       SET processing_status = 'profile_saved'
       WHERE user_id = ? AND is_active = 1 AND processing_status IN ('extraction_successful', 'review_required')`,
      userId
    );
  }

  await invalidateCareerSnapshotAsync(userId, 'career_profile_saved');

  return {
    ...normalized,
    userId,
    createdAt,
    updatedAt: now,
    completion: calculateProfileCompletion(normalized),
  };
}
