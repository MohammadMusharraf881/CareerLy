import crypto from 'node:crypto';
import { getAsyncDb } from '../db/dbAdapter.js';
import type {
  DiscoveredJob,
  DiscoveredJobRequirements,
  EmploymentType,
  ExperienceRange,
  FreshnessStatus,
  WorkArrangement,
} from '../types/index.js';
import { extractJobRequirements } from './jobService.js';
import { getConfig } from '../config/env.js';
import {
  getAlternativeLocationSuggestions,
  inferIndianLocationParts,
  matchesIndianLocationFilter,
  normalizeLocationQuery,
} from './indiaLocations.js';

const SUSPICIOUS_PATTERNS: Array<{ flag: string; regex: RegExp }> = [
  {
    flag: 'Mentions registration fee, security deposit, or payment from applicant',
    regex: /\b(registration\s+fee|security\s+deposit|pay\s+to\s+apply|refundable\s+deposit|training\s+fee)\b/i,
  },
  {
    flag: 'Requests sensitive identity/banking documents (Aadhaar, PAN, bank account)',
    regex: /\b(aadhaar|aadhar|pan\s+card|bank\s+account\s+details|otp|cvv)\b/i,
  },
  {
    flag: 'Unverified personal messaging contact for hiring (WhatsApp/Telegram only)',
    regex: /\b(whatsapp\s+only|telegram\s+only|dm\s+on\s+telegram)\b/i,
  },
];

export function detectSuspiciousFlags(description: string, applyUrl: string): string[] {
  const flags: string[] = [];
  for (const p of SUSPICIOUS_PATTERNS) {
    if (p.regex.test(description)) {
      flags.push(p.flag);
    }
  }
  if (applyUrl && !/^https:\/\//i.test(applyUrl)) {
    flags.push('Application URL does not use HTTPS');
  }
  return flags;
}

export function stripHtml(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function inferExperienceRange(text: string): ExperienceRange {
  const lower = text.toLowerCase();
  if (/\bintern(?:ship)?\b/.test(lower)) return 'internship';
  if (/\b(fresher|graduate\s+trainee|entry[\s-]?level)\b/.test(lower)) return 'fresher';
  if (/\b0\s*[-–to]+\s*1\s*year/.test(lower)) return '0-1';
  if (/\b1\s*[-–to]+\s*3\s*years?/.test(lower)) return '1-3';
  if (/\b3\s*[-–to]+\s*5\s*years?/.test(lower)) return '3-5';
  if (/\b(5\s*[-–to]+\s*10|[5-9]\+?)\s*years?/.test(lower)) return '5-10';
  if (/\b10\+?\s*years?/.test(lower)) return '10+';
  return '1-3';
}

function inferEducation(text: string): string {
  const matches: string[] = [];
  if (/\b(b\.?tech|b\.?e\.?|bachelor|b\.?sc|bca|undergraduate)\b/i.test(text)) {
    matches.push("Bachelor's Degree (B.Tech / B.E. / B.Sc / BCA)");
  }
  if (/\b(m\.?tech|m\.?sc|mca|mba|master)\b/i.test(text)) {
    matches.push("Master's Degree");
  }
  if (/\bany\s+graduate\b/i.test(text)) {
    matches.push('Any Graduate');
  }
  return matches.join(' or ') || 'Not specified';
}

export interface NormalizedJobInput {
  externalId: string;
  sourceName: string;
  sourceType: 'public_api' | 'company_career_page' | 'user_submitted';
  sourceUrl: string;
  applyUrl: string;
  title: string;
  company: string;
  companyUrl?: string;
  industry?: string;
  location: string;
  workArrangement?: WorkArrangement;
  employmentType?: EmploymentType;
  experienceLevel?: ExperienceRange;
  salaryMinLpa?: number | null;
  salaryMaxLpa?: number | null;
  salaryDisplay?: string;
  description: string;
  publishedAt?: string | null;
  deadlineAt?: string | null;
  freshnessStatus?: FreshnessStatus;
  verificationStatus?: 'source_confirmed' | 'unverified_source';
}

export async function normalizeAndUpsertJob(input: NormalizedJobInput): Promise<DiscoveredJob> {
  const db = getAsyncDb();
  const now = new Date().toISOString();
  const cleanDesc = stripHtml(input.description);
  const baseReqs = extractJobRequirements(cleanDesc);

  const softSkills = ['Communication', 'Problem Solving', 'Leadership', 'Agile', 'Scrum'].filter((s) =>
    cleanDesc.toLowerCase().includes(s.toLowerCase())
  );
  const educationRequirements = inferEducation(cleanDesc);
  const extractedRequirements: DiscoveredJobRequirements = {
    ...baseReqs,
    softSkills,
    educationRequirements,
  };

  const locParts = inferIndianLocationParts(input.location || '');
  const workArrangement: WorkArrangement =
    input.workArrangement ||
    (/remote/i.test(input.location + ' ' + cleanDesc)
      ? 'remote'
      : /hybrid/i.test(cleanDesc)
        ? 'hybrid'
        : 'onsite');

  const employmentType: EmploymentType =
    input.employmentType ||
    (/\bintern(?:ship)?\b/i.test(input.title)
      ? 'internship'
      : /\bcontract\b/i.test(cleanDesc)
        ? 'contract'
        : /\bpart[\s-]?time\b/i.test(cleanDesc)
          ? 'part_time'
          : 'full_time');

  const experienceLevel = input.experienceLevel || inferExperienceRange(`${input.title} ${cleanDesc}`);
  const suspiciousFlags = detectSuspiciousFlags(cleanDesc, input.applyUrl);

  let freshnessStatus: FreshnessStatus = input.freshnessStatus ?? 'active';
  if (input.deadlineAt && new Date(input.deadlineAt).getTime() < Date.now()) {
    freshnessStatus = 'expired';
  }

  // Deduplicate by (source_name, external_id) or normalized (title + company)
  const existingByExt = await db.get<{ id: string }>(
    'SELECT id FROM discovered_jobs WHERE source_name = ? AND external_id = ?',
    input.sourceName,
    input.externalId
  );

  const existingByTitleCo = !existingByExt
    ? await db.get<{ id: string }>(
        'SELECT id FROM discovered_jobs WHERE lower(title) = lower(?) AND lower(company) = lower(?)',
        input.title.trim(),
        input.company.trim()
      )
    : undefined;

  const existingId = existingByExt?.id ?? existingByTitleCo?.id;

  if (existingId) {
    await db.run(
      `UPDATE discovered_jobs SET
        apply_url = ?, location = ?, description = ?, extracted_requirements_json = ?,
        last_checked_at = ?, freshness_status = ?, suspicious_flags_json = ?,
        is_flagged = CASE WHEN is_flagged = 1 THEN 1 ELSE ? END
       WHERE id = ?`,
      input.applyUrl,
      input.location,
      cleanDesc,
      JSON.stringify(extractedRequirements),
      now,
      freshnessStatus,
      JSON.stringify(suspiciousFlags),
      suspiciousFlags.length > 0 ? 1 : 0,
      existingId
    );
    return (await getDiscoveredJobById(existingId))!;
  }

  const id = crypto.randomUUID();
  await db.run(
    `INSERT INTO discovered_jobs (
      id, external_id, source_name, source_type, source_url, apply_url, title, company,
      company_url, industry, location, city, state, country, work_arrangement, employment_type,
      experience_level, salary_min_lpa, salary_max_lpa, salary_display, education_requirements,
      description, extracted_requirements_json, published_at, deadline_at, last_checked_at,
      freshness_status, verification_status, suspicious_flags_json, is_flagged, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    input.externalId,
    input.sourceName,
    input.sourceType,
    input.sourceUrl,
    input.applyUrl,
    input.title.trim(),
    input.company.trim(),
    input.companyUrl ?? '',
    input.industry ?? 'Technology',
    input.location.trim(),
    locParts.city,
    locParts.state,
    locParts.country,
    workArrangement,
    employmentType,
    experienceLevel,
    input.salaryMinLpa ?? null,
    input.salaryMaxLpa ?? null,
    input.salaryDisplay ?? '',
    educationRequirements,
    cleanDesc,
    JSON.stringify(extractedRequirements),
    input.publishedAt ?? null,
    input.deadlineAt ?? null,
    now,
    freshnessStatus,
    input.verificationStatus ?? 'source_confirmed',
    JSON.stringify(suspiciousFlags),
    suspiciousFlags.length > 0 ? 1 : 0,
    now
  );

  // Upsert reliable company metadata
  if (input.company.trim()) {
    await db.run(
      `INSERT OR IGNORE INTO companies (id, name, industry, website, careers_url, location, overview, source_name, source_date, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      crypto.randomUUID(),
      input.company.trim(),
      input.industry ?? 'Technology',
      input.companyUrl ?? '',
      input.sourceUrl,
      input.location.trim(),
      `Opportunities sourced from ${input.sourceName}.`,
      input.sourceName,
      now,
      now
    );
  }

  return (await getDiscoveredJobById(id))!;
}

function mapDiscoveredJobRow(row: Record<string, unknown>): DiscoveredJob {
  return {
    id: String(row.id),
    externalId: String(row.external_id),
    sourceName: String(row.source_name),
    sourceType: row.source_type as DiscoveredJob['sourceType'],
    sourceUrl: String(row.source_url),
    applyUrl: String(row.apply_url),
    title: String(row.title),
    company: String(row.company),
    companyUrl: String(row.company_url || ''),
    industry: String(row.industry || 'Technology'),
    location: String(row.location || ''),
    city: String(row.city || ''),
    state: String(row.state || ''),
    country: String(row.country || ''),
    workArrangement: row.work_arrangement as WorkArrangement,
    employmentType: row.employment_type as EmploymentType,
    experienceLevel: row.experience_level as ExperienceRange,
    salaryMinLpa: row.salary_min_lpa !== null ? Number(row.salary_min_lpa) : null,
    salaryMaxLpa: row.salary_max_lpa !== null ? Number(row.salary_max_lpa) : null,
    salaryDisplay: String(row.salary_display || ''),
    educationRequirements: String(row.education_requirements || ''),
    description: String(row.description),
    extractedRequirements: JSON.parse(String(row.extracted_requirements_json)) as DiscoveredJobRequirements,
    publishedAt: row.published_at ? String(row.published_at) : null,
    deadlineAt: row.deadline_at ? String(row.deadline_at) : null,
    lastCheckedAt: String(row.last_checked_at),
    freshnessStatus: row.freshness_status as FreshnessStatus,
    verificationStatus: row.verification_status as DiscoveredJob['verificationStatus'],
    suspiciousFlags: JSON.parse(String(row.suspicious_flags_json || '[]')) as string[],
    isFlagged: Number(row.is_flagged) === 1,
  };
}

export async function getDiscoveredJobById(id: string): Promise<DiscoveredJob | null> {
  const db = getAsyncDb();
  const row = await db.get<Record<string, unknown>>(
    'SELECT * FROM discovered_jobs WHERE id = ?',
    id
  );
  return row ? mapDiscoveredJobRow(row) : null;
}

export async function syncPublicJobFeeds(
  query?: string,
  location?: string
): Promise<{
  syncedCount: number;
  indiaCount: number;
  duplicatesRemoved: number;
  sourcesChecked: string[];
  skippedOptional: string[];
  errors: string[];
}> {
  const cfg = getConfig();
  const sourcesChecked: string[] = [];
  const skippedOptional: string[] = [];
  const errors: string[] = [];
  let syncedCount = 0;
  let indiaCount = 0;
  let duplicatesRemoved = 0;
  const seenKeys = new Set<string>();

  const trackAndUpsert = async (input: NormalizedJobInput) => {
    const dedupeKey = `${input.title.trim().toLowerCase()}|${input.company.trim().toLowerCase()}`;
    if (seenKeys.has(dedupeKey)) {
      duplicatesRemoved += 1;
      return;
    }
    seenKeys.add(dedupeKey);
    const saved = await normalizeAndUpsertJob(input);
    syncedCount += 1;
    if (saved.country === 'India') {
      indiaCount += 1;
    }
  };

  const normalizedLoc = location ? normalizeLocationQuery(location) : '';
  const whereQuery =
    normalizedLoc && normalizedLoc !== 'India' && !normalizedLoc.startsWith('Remote')
      ? normalizedLoc
      : 'India';

  // 1. Adzuna India API (Optional — ADZUNA_APP_ID + ADZUNA_APP_KEY)
  if (cfg.adzunaAppId && cfg.adzunaAppKey) {
    try {
      const params = new URLSearchParams({
        app_id: cfg.adzunaAppId,
        app_key: cfg.adzunaAppKey,
        results_per_page: '20',
        what: query?.trim() || 'software engineer',
        where: whereQuery,
      });
      const url = `https://api.adzuna.com/v1/api/jobs/in/search/1?${params.toString()}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
      sourcesChecked.push('Adzuna India API');
      if (res.ok) {
        const data = (await res.json()) as {
          results?: Array<{
            id?: string | number;
            title?: string;
            company?: { display_name?: string };
            category?: { label?: string };
            location?: { display_name?: string };
            description?: string;
            redirect_url?: string;
            created?: string;
            salary_min?: number;
            salary_max?: number;
          }>;
        };
        for (const item of data.results ?? []) {
          if (!item.title || !item.redirect_url) continue;
          const locText = item.location?.display_name
            ? `${item.location.display_name}, India`
            : `${whereQuery}, India`;
          await trackAndUpsert({
            externalId: String(item.id ?? `${item.title}-${item.company?.display_name ?? ''}`),
            sourceName: 'Adzuna India API',
            sourceType: 'public_api',
            sourceUrl: 'https://www.adzuna.in',
            applyUrl: item.redirect_url,
            title: item.title,
            company: item.company?.display_name || 'Employer on Adzuna India',
            industry: item.category?.label || 'Technology',
            location: locText,
            salaryMinLpa:
              typeof item.salary_min === 'number' && item.salary_min > 0
                ? Number((item.salary_min / 100000).toFixed(2))
                : null,
            salaryMaxLpa:
              typeof item.salary_max === 'number' && item.salary_max > 0
                ? Number((item.salary_max / 100000).toFixed(2))
                : null,
            salaryDisplay:
              typeof item.salary_min === 'number' && typeof item.salary_max === 'number' && item.salary_max > 0
                ? `₹${(item.salary_min / 100000).toFixed(1)}–${(item.salary_max / 100000).toFixed(1)} LPA`
                : '',
            description: item.description || item.title,
            publishedAt: item.created || null,
            freshnessStatus: 'active',
            verificationStatus: 'source_confirmed',
          });
        }
      } else {
        errors.push(`Adzuna India API returned HTTP ${res.status}`);
      }
    } catch (err) {
      errors.push(`Adzuna India API unavailable: ${err instanceof Error ? err.message : 'network error'}`);
    }
  } else {
    skippedOptional.push('Adzuna India API (set ADZUNA_APP_ID and ADZUNA_APP_KEY in .env)');
  }

  // 2. Jooble India API (Optional — JOOBLE_API_KEY)
  if (cfg.joobleApiKey) {
    try {
      const url = `https://in.jooble.org/api/${encodeURIComponent(cfg.joobleApiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          keywords: query?.trim() || 'software developer',
          location: whereQuery,
        }),
        signal: AbortSignal.timeout(8000),
      });
      sourcesChecked.push('Jooble India API');
      if (res.ok) {
        const data = (await res.json()) as {
          jobs?: Array<{
            id?: string | number;
            title?: string;
            location?: string;
            snippet?: string;
            salary?: string;
            source?: string;
            link?: string;
            company?: string;
            updated?: string;
          }>;
        };
        for (const item of (data.jobs ?? []).slice(0, 20)) {
          if (!item.title || !item.link) continue;
          const locText = item.location
            ? /india/i.test(item.location)
              ? item.location
              : `${item.location}, India`
            : `${whereQuery}, India`;
          await trackAndUpsert({
            externalId: String(item.id ?? item.link),
            sourceName: 'Jooble India API',
            sourceType: 'public_api',
            sourceUrl: 'https://in.jooble.org',
            applyUrl: item.link,
            title: item.title,
            company: item.company || item.source || 'Employer via Jooble India',
            industry: 'Technology',
            location: locText,
            salaryDisplay: item.salary || '',
            description: item.snippet || item.title,
            publishedAt: item.updated || null,
            freshnessStatus: 'active',
            verificationStatus: 'source_confirmed',
          });
        }
      } else {
        errors.push(`Jooble India API returned HTTP ${res.status}`);
      }
    } catch (err) {
      errors.push(`Jooble India API unavailable: ${err instanceof Error ? err.message : 'network error'}`);
    }
  } else {
    skippedOptional.push('Jooble India API (set JOOBLE_API_KEY in .env)');
  }

  // 3. Remotive Public API (permitted public JSON endpoint — remote/global roles)
  try {
    const searchTerm = query?.trim() || '';
    const url = `https://remotive.com/api/remote-jobs?limit=20${searchTerm ? `&search=${encodeURIComponent(searchTerm)}` : ''}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(7000) });
    sourcesChecked.push('Remotive Public API');
    if (res.ok) {
      const data = (await res.json()) as {
        jobs?: Array<{
          id: number;
          url: string;
          title: string;
          company_name: string;
          category: string;
          job_type: string;
          publication_date: string;
          candidate_required_location: string;
          salary: string;
          description: string;
        }>;
      };
      for (const item of data.jobs ?? []) {
        await trackAndUpsert({
          externalId: String(item.id),
          sourceName: 'Remotive Public API',
          sourceType: 'public_api',
          sourceUrl: 'https://remotive.com/api/remote-jobs',
          applyUrl: item.url,
          title: item.title,
          company: item.company_name,
          industry: item.category || 'Technology',
          location: item.candidate_required_location || 'Remote',
          workArrangement: 'remote',
          employmentType: item.job_type === 'contract' ? 'contract' : 'full_time',
          salaryDisplay: item.salary || '',
          description: item.description,
          publishedAt: item.publication_date,
          freshnessStatus: 'active',
          verificationStatus: 'source_confirmed',
        });
      }
    }
  } catch (err) {
    errors.push(`Remotive API unavailable: ${err instanceof Error ? err.message : 'network error'}`);
  }

  // 4. Arbeitnow Public Job Board API (permitted public JSON endpoint — primarily Europe/international)
  try {
    const res = await fetch('https://www.arbeitnow.com/api/job-board-api', {
      signal: AbortSignal.timeout(7000),
    });
    sourcesChecked.push('Arbeitnow Public API');
    if (res.ok) {
      const data = (await res.json()) as {
        data?: Array<{
          slug: string;
          company_name: string;
          title: string;
          description: string;
          remote: boolean;
          url: string;
          location: string;
          created_at: number;
        }>;
      };
      for (const item of (data.data ?? []).slice(0, 20)) {
        await trackAndUpsert({
          externalId: item.slug,
          sourceName: 'Arbeitnow Public API',
          sourceType: 'public_api',
          sourceUrl: 'https://www.arbeitnow.com/api/job-board-api',
          applyUrl: item.url,
          title: item.title,
          company: item.company_name,
          industry: 'Technology',
          location: item.location || (item.remote ? 'Remote' : ''),
          workArrangement: item.remote ? 'remote' : 'onsite',
          description: item.description,
          publishedAt: item.created_at ? new Date(item.created_at * 1000).toISOString() : null,
          freshnessStatus: 'active',
          verificationStatus: 'source_confirmed',
        });
      }
    }
  } catch (err) {
    errors.push(`Arbeitnow API unavailable: ${err instanceof Error ? err.message : 'network error'}`);
  }

  return { syncedCount, indiaCount, duplicatesRemoved, sourcesChecked, skippedOptional, errors };
}

export interface JobSearchFilters {
  query?: string;
  skills?: string[];
  company?: string;
  industry?: string;
  location?: string;
  experienceLevel?: ExperienceRange;
  employmentType?: EmploymentType;
  workArrangement?: WorkArrangement;
  minSalaryLpa?: number;
  postedWithinDays?: number;
  education?: string;
  includeExpired?: boolean;
  page?: number;
  limit?: number;
}

export async function searchDiscoveredJobs(filters: JobSearchFilters = {}): Promise<{
  jobs: DiscoveredJob[];
  total: number;
  page: number;
  limit: number;
  normalizedLocation: string;
  alternatives: string[];
  emptyMessage: string;
}> {
  const db = getAsyncDb();
  const rows = await db.all<Record<string, unknown>>(
    'SELECT * FROM discovered_jobs ORDER BY published_at DESC, created_at DESC'
  );

  let jobs = rows.map(mapDiscoveredJobRow);
  const normalizedLocation = filters.location?.trim() ? normalizeLocationQuery(filters.location) : '';

  if (!filters.includeExpired) {
    jobs = jobs.filter((j) => j.freshnessStatus !== 'expired');
  }

  if (filters.query?.trim()) {
    const q = filters.query.trim().toLowerCase();
    jobs = jobs.filter(
      (j) =>
        j.title.toLowerCase().includes(q) ||
        j.company.toLowerCase().includes(q) ||
        j.description.toLowerCase().includes(q) ||
        j.extractedRequirements.requiredSkills.some((s) => s.toLowerCase().includes(q))
    );
  }

  if (filters.skills && filters.skills.length > 0) {
    const reqs = filters.skills.map((s) => s.trim().toLowerCase()).filter(Boolean);
    jobs = jobs.filter((j) =>
      reqs.every(
        (skill) =>
          j.extractedRequirements.requiredSkills.some((rs) => rs.toLowerCase().includes(skill)) ||
          j.description.toLowerCase().includes(skill)
      )
    );
  }

  if (filters.company?.trim()) {
    const c = filters.company.trim().toLowerCase();
    jobs = jobs.filter((j) => j.company.toLowerCase().includes(c));
  }

  if (filters.industry?.trim()) {
    const ind = filters.industry.trim().toLowerCase();
    jobs = jobs.filter((j) => j.industry.toLowerCase().includes(ind));
  }

  if (filters.location?.trim()) {
    jobs = jobs.filter((j) => matchesIndianLocationFilter(j, filters.location!));
  }

  if (filters.experienceLevel) {
    jobs = jobs.filter((j) => j.experienceLevel === filters.experienceLevel);
  }

  if (filters.employmentType) {
    jobs = jobs.filter((j) => j.employmentType === filters.employmentType);
  }

  if (filters.workArrangement) {
    jobs = jobs.filter((j) => j.workArrangement === filters.workArrangement);
  }

  if (filters.minSalaryLpa !== undefined && filters.minSalaryLpa > 0) {
    jobs = jobs.filter(
      (j) => j.salaryMaxLpa !== null && j.salaryMaxLpa >= filters.minSalaryLpa!
    );
  }

  if (filters.postedWithinDays && filters.postedWithinDays > 0) {
    const cutoff = Date.now() - filters.postedWithinDays * 24 * 60 * 60 * 1000;
    jobs = jobs.filter((j) => j.publishedAt && new Date(j.publishedAt).getTime() >= cutoff);
  }

  if (filters.education?.trim()) {
    const edu = filters.education.trim().toLowerCase();
    jobs = jobs.filter((j) => j.educationRequirements.toLowerCase().includes(edu));
  }

  const page = Math.max(1, filters.page ?? 1);
  const limit = Math.min(50, Math.max(1, filters.limit ?? 20));
  const total = jobs.length;
  const paged = jobs.slice((page - 1) * limit, page * limit);
  const alternatives = total === 0 ? getAlternativeLocationSuggestions(filters.location || '') : [];
  const emptyMessage =
    total === 0
      ? normalizedLocation
        ? `No verified openings matched "${normalizedLocation}". Careerly does not substitute unrelated international jobs for Indian city searches. Try ${alternatives.slice(0, 3).join(', ')}, configure ADZUNA/JOOBLE India API keys, or import an official careers link.`
        : 'No verified job openings match the selected filters yet.'
      : '';

  return { jobs: paged, total, page, limit, normalizedLocation, alternatives, emptyMessage };
}

export async function reportSuspiciousJob(jobId: string, reason: string): Promise<DiscoveredJob | null> {
  const job = await getDiscoveredJobById(jobId);
  if (!job) return null;

  const flags = Array.from(new Set([...job.suspiciousFlags, `User reported: ${reason.trim()}`]));
  const db = getAsyncDb();
  await db.run(
    'UPDATE discovered_jobs SET is_flagged = 1, suspicious_flags_json = ? WHERE id = ?',
    JSON.stringify(flags),
    jobId
  );

  return getDiscoveredJobById(jobId);
}
