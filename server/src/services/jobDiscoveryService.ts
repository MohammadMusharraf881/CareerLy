import crypto from 'node:crypto';
import { getDb } from '../db/database.js';
import type {
  DiscoveredJob,
  DiscoveredJobRequirements,
  EmploymentType,
  ExperienceRange,
  FreshnessStatus,
  WorkArrangement,
} from '../types/index.js';
import { extractJobRequirements } from './jobService.js';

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

function inferIndianLocationParts(location: string): { city: string; state: string; country: string } {
  const lower = location.toLowerCase();
  const cityStateMap: Array<[string, string, string]> = [
    ['bengaluru', 'Bengaluru', 'Karnataka'],
    ['bangalore', 'Bengaluru', 'Karnataka'],
    ['mumbai', 'Mumbai', 'Maharashtra'],
    ['pune', 'Pune', 'Maharashtra'],
    ['hyderabad', 'Hyderabad', 'Telangana'],
    ['chennai', 'Chennai', 'Tamil Nadu'],
    ['delhi', 'New Delhi', 'Delhi'],
    ['noida', 'Noida', 'Uttar Pradesh'],
    ['gurugram', 'Gurugram', 'Haryana'],
    ['gurgaon', 'Gurugram', 'Haryana'],
    ['kolkata', 'Kolkata', 'West Bengal'],
    ['ahmedabad', 'Ahmedabad', 'Gujarat'],
    ['jaipur', 'Jaipur', 'Rajasthan'],
    ['kochi', 'Kochi', 'Kerala'],
  ];

  for (const [needle, city, state] of cityStateMap) {
    if (lower.includes(needle)) {
      return { city, state, country: 'India' };
    }
  }
  if (lower.includes('india')) {
    return { city: '', state: '', country: 'India' };
  }
  if (lower.includes('remote') || lower.includes('worldwide') || lower.includes('anywhere')) {
    return { city: 'Remote', state: '', country: 'Global / Remote' };
  }
  return { city: location.split(',')[0]?.trim() || '', state: '', country: 'International' };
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

export function normalizeAndUpsertJob(input: NormalizedJobInput): DiscoveredJob {
  const db = getDb();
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
  const existingByExt = db
    .prepare('SELECT id FROM discovered_jobs WHERE source_name = ? AND external_id = ?')
    .get(input.sourceName, input.externalId) as { id: string } | undefined;

  const existingByTitleCo = !existingByExt
    ? (db
        .prepare('SELECT id FROM discovered_jobs WHERE lower(title) = lower(?) AND lower(company) = lower(?)')
        .get(input.title.trim(), input.company.trim()) as { id: string } | undefined)
    : undefined;

  const existingId = existingByExt?.id ?? existingByTitleCo?.id;

  if (existingId) {
    db.prepare(
      `UPDATE discovered_jobs SET
        apply_url = ?, location = ?, description = ?, extracted_requirements_json = ?,
        last_checked_at = ?, freshness_status = ?, suspicious_flags_json = ?,
        is_flagged = CASE WHEN is_flagged = 1 THEN 1 ELSE ? END
       WHERE id = ?`
    ).run(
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
    return getDiscoveredJobById(existingId)!;
  }

  const id = crypto.randomUUID();
  db.prepare(
    `INSERT INTO discovered_jobs (
      id, external_id, source_name, source_type, source_url, apply_url, title, company,
      company_url, industry, location, city, state, country, work_arrangement, employment_type,
      experience_level, salary_min_lpa, salary_max_lpa, salary_display, education_requirements,
      description, extracted_requirements_json, published_at, deadline_at, last_checked_at,
      freshness_status, verification_status, suspicious_flags_json, is_flagged, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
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
    db.prepare(
      `INSERT OR IGNORE INTO companies (id, name, industry, website, careers_url, location, overview, source_name, source_date, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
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

  return getDiscoveredJobById(id)!;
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

export function getDiscoveredJobById(id: string): DiscoveredJob | null {
  const db = getDb();
  const row = db.prepare('SELECT * FROM discovered_jobs WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  return row ? mapDiscoveredJobRow(row) : null;
}

export async function syncPublicJobFeeds(query?: string): Promise<{
  syncedCount: number;
  sourcesChecked: string[];
  errors: string[];
}> {
  const sourcesChecked: string[] = [];
  const errors: string[] = [];
  let syncedCount = 0;

  // 1. Remotive Public API (permitted public JSON endpoint)
  try {
    const url = `https://remotive.com/api/remote-jobs?limit=20${query ? `&search=${encodeURIComponent(query)}` : ''}`;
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
        normalizeAndUpsertJob({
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
        syncedCount++;
      }
    }
  } catch (err) {
    errors.push(`Remotive API unavailable: ${err instanceof Error ? err.message : 'network error'}`);
  }

  // 2. Arbeitnow Public Job Board API (permitted public JSON endpoint)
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
        normalizeAndUpsertJob({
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
        syncedCount++;
      }
    }
  } catch (err) {
    errors.push(`Arbeitnow API unavailable: ${err instanceof Error ? err.message : 'network error'}`);
  }

  return { syncedCount, sourcesChecked, errors };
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

export function searchDiscoveredJobs(filters: JobSearchFilters = {}): {
  jobs: DiscoveredJob[];
  total: number;
  page: number;
  limit: number;
} {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM discovered_jobs ORDER BY published_at DESC, created_at DESC').all() as Array<
    Record<string, unknown>
  >;

  let jobs = rows.map(mapDiscoveredJobRow);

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
    const loc = filters.location.trim().toLowerCase();
    jobs = jobs.filter(
      (j) =>
        j.location.toLowerCase().includes(loc) ||
        j.city.toLowerCase().includes(loc) ||
        j.state.toLowerCase().includes(loc) ||
        j.country.toLowerCase().includes(loc)
    );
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

  return { jobs: paged, total, page, limit };
}

export function reportSuspiciousJob(jobId: string, reason: string): DiscoveredJob | null {
  const job = getDiscoveredJobById(jobId);
  if (!job) return null;

  const flags = Array.from(new Set([...job.suspiciousFlags, `User reported: ${reason.trim()}`]));
  const db = getDb();
  db.prepare(
    'UPDATE discovered_jobs SET is_flagged = 1, suspicious_flags_json = ? WHERE id = ?'
  ).run(JSON.stringify(flags), jobId);

  return getDiscoveredJobById(jobId);
}
