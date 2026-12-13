import { inferIndianLocationParts, normalizeLocationQuery } from '../../indiaLocations.js';
import type { CommonJob, JobProvider, ProviderSearchQuery, ProviderSearchResult, ProviderStatus } from '../types.js';

const YOUTH4WORK_SEARCH_URL = 'https://mcp.youth4work.com/api/v1/public/tools/search_jobs';

interface Youth4workRawJob {
  id?: string | number;
  job_id?: string | number;
  title?: string;
  company?: string;
  company_name?: string;
  city?: string;
  location?: string;
  type?: string;
  employment_type?: string;
  experience?: string;
  salary?: string;
  description?: string;
  url?: string;
  link?: string;
  posted_at?: string;
  government?: boolean;
}

function stripTags(raw: string): string {
  return raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

export function normalizeYouth4workJob(raw: Youth4workRawJob): CommonJob | null {
  const title = (raw.title || '').trim();
  const extId = String(raw.id ?? raw.job_id ?? '').trim();
  const url = (raw.url || raw.link || '').trim();
  if (!title || !extId || !url) return null;

  const locRaw = (raw.city || raw.location || 'India').trim();
  const locParts = inferIndianLocationParts(locRaw);
  const rawType = (raw.type || raw.employment_type || '').trim();
  const desc = stripTags(raw.description || `${title} at ${raw.company || raw.company_name || 'Employer'} (${locRaw}).`);
  const isRemote = /remote|work\s*from\s*home|wfh/i.test(`${locRaw} ${rawType} ${title}`);

  return {
    id: `youth4work:${extId}`,
    externalJobId: extId,
    provider: 'youth4work',
    providerLabel: 'Youth4work (India)',
    title,
    company: (raw.company || raw.company_name || 'Employer on Youth4work').trim(),
    description: desc,
    excerpt: desc.slice(0, 240),
    location: locRaw,
    city: locParts.city || null,
    state: locParts.state || null,
    country: locParts.country === 'International' ? 'India' : locParts.country,
    workplaceType: isRemote ? 'remote' : 'onsite',
    employmentType: rawType || null,
    salaryMin: null,
    salaryMax: null,
    salaryCurrency: raw.salary ? 'INR' : null,
    salaryPeriod: null,
    salaryDisplay: raw.salary?.trim() || null,
    experience: raw.experience?.trim() || null,
    skills: [],
    postedAt: raw.posted_at ? new Date(raw.posted_at).toISOString() : null,
    retrievedAt: new Date().toISOString(),
    expiresAt: null,
    sourceUrl: url,
    applicationUrl: url,
    status: 'active',
  };
}

export class Youth4workProvider implements JobProvider {
  readonly id = 'youth4work' as const;
  readonly name = 'Youth4work (India)';
  private lastSuccessAt: string | null = null;
  private lastResultCount = 0;
  private lastError: string | null = null;
  private rateLimitState: 'ok' | 'limited' | 'unknown' = 'unknown';

  async searchJobs(params: ProviderSearchQuery): Promise<ProviderSearchResult> {
    const cityNorm = params.location ? normalizeLocationQuery(params.location) : '';
    const payload: Record<string, unknown> = {
      query: params.query?.trim() || 'developer',
      page: params.page ?? 1,
    };
    if (cityNorm && cityNorm !== 'India' && !cityNorm.startsWith('Remote')) {
      payload.city = cityNorm;
    }
    if (params.employmentType?.toLowerCase() === 'internship') {
      payload.type = 'internship';
    }

    try {
      const res = await fetch(YOUTH4WORK_SEARCH_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(8000),
      });

      if (res.status === 429) {
        this.rateLimitState = 'limited';
        this.lastError = 'Rate limit reached (60 req/min/IP).';
        return { jobs: [], hasMore: false };
      }

      if (!res.ok) {
        this.lastError = `HTTP ${res.status}`;
        return { jobs: [], hasMore: false };
      }

      const data = (await res.json()) as {
        jobs?: Youth4workRawJob[];
        results?: Youth4workRawJob[];
        data?: { jobs?: Youth4workRawJob[]; hasMore?: boolean } | Youth4workRawJob[];
        hasMore?: boolean;
      };

      const rawList: Youth4workRawJob[] = Array.isArray(data.jobs)
        ? data.jobs
        : Array.isArray(data.results)
          ? data.results
          : Array.isArray(data.data)
            ? data.data
            : Array.isArray(data.data?.jobs)
              ? data.data.jobs
              : [];

      const jobs = rawList
        .map(normalizeYouth4workJob)
        .filter((j): j is CommonJob => Boolean(j));

      const hasMore = Boolean(
        data.hasMore ?? (!Array.isArray(data.data) && data.data?.hasMore) ?? rawList.length >= 20
      );

      this.lastSuccessAt = new Date().toISOString();
      this.lastResultCount = jobs.length;
      this.lastError = null;
      this.rateLimitState = 'ok';

      return { jobs, hasMore };
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : 'Network error';
      throw err;
    }
  }

  getProviderStatus(): ProviderStatus {
    return {
      id: this.id,
      name: this.name,
      enabled: true,
      requiresApiKey: false,
      configured: true,
      coverageNote: 'Public India jobs & internships API (60 req/min/IP, no key required).',
      lastSuccessAt: this.lastSuccessAt,
      lastResultCount: this.lastResultCount,
      lastError: this.lastError,
      rateLimitState: this.rateLimitState,
    };
  }
}
