import type { CommonJob, JobProvider, ProviderSearchQuery, ProviderSearchResult, ProviderStatus } from '../types.js';

const HIMALAYAS_SEARCH_URL = 'https://himalayas.app/jobs/api/search';

interface HimalayasRawJob {
  guid?: string;
  title?: string;
  excerpt?: string;
  description?: string;
  companyName?: string;
  employmentType?: string;
  minSalary?: number | null;
  maxSalary?: number | null;
  salaryPeriod?: string | null;
  currency?: string | null;
  seniority?: string[];
  locationRestrictions?: string[];
  timezoneRestrictions?: string[];
  pubDate?: number | null;
  expiryDate?: number | null;
  applicationLink?: string;
}

function stripTags(raw: string): string {
  return raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

export function normalizeHimalayasJob(raw: HimalayasRawJob): CommonJob | null {
  const title = (raw.title || '').trim();
  const guid = (raw.guid || '').trim();
  const appLink = (raw.applicationLink || guid).trim();
  if (!title || !guid || !appLink) return null;

  const nowSec = Math.floor(Date.now() / 1000);
  if (raw.expiryDate && raw.expiryDate < nowSec) {
    return null; // Drop expired listings per Himalayas attribution guidelines
  }

  const restrictions = raw.locationRestrictions ?? [];
  const indiaEligible =
    restrictions.length === 0 ||
    restrictions.some((r) => /^(in|india|worldwide|anywhere|global|apac)$/i.test(r.trim()));
  const isIndiaSpecific = restrictions.some((r) => /^(in|india)$/i.test(r.trim()));

  const locLabel = isIndiaSpecific
    ? 'Remote — India'
    : restrictions.length > 0
      ? `Remote (${restrictions.slice(0, 3).join(', ')})`
      : 'Remote (Worldwide)';

  const desc = stripTags(raw.description || raw.excerpt || '');
  const minSal = typeof raw.minSalary === 'number' ? raw.minSalary : null;
  const maxSal = typeof raw.maxSalary === 'number' ? raw.maxSalary : null;
  const currency = raw.currency?.trim() || null;
  const period = raw.salaryPeriod?.trim() || null;
  const salaryDisplay =
    minSal !== null && maxSal !== null && currency
      ? `${currency} ${minSal.toLocaleString()}–${maxSal.toLocaleString()}${period ? ` / ${period}` : ''}`
      : null;

  return {
    id: `himalayas:${encodeURIComponent(guid)}`,
    externalJobId: guid,
    provider: 'himalayas',
    providerLabel: 'Himalayas (Remote)',
    title,
    company: (raw.companyName || 'Employer on Himalayas').trim(),
    description: desc,
    excerpt: stripTags(raw.excerpt || desc).slice(0, 240),
    location: locLabel,
    city: isIndiaSpecific ? 'Remote — India' : 'Remote',
    state: null,
    country: isIndiaSpecific ? 'India' : indiaEligible ? 'Global / Remote' : 'International',
    workplaceType: 'remote',
    employmentType: raw.employmentType?.trim() || null,
    salaryMin: minSal,
    salaryMax: maxSal,
    salaryCurrency: currency,
    salaryPeriod: period,
    salaryDisplay,
    experience: raw.seniority?.join(', ') || null,
    skills: [],
    postedAt: raw.pubDate ? new Date(raw.pubDate * 1000).toISOString() : null,
    retrievedAt: new Date().toISOString(),
    expiresAt: raw.expiryDate ? new Date(raw.expiryDate * 1000).toISOString() : null,
    sourceUrl: guid,
    applicationUrl: appLink,
    status: 'active',
  };
}

export class HimalayasProvider implements JobProvider {
  readonly id = 'himalayas' as const;
  readonly name = 'Himalayas (Remote)';
  private lastSuccessAt: string | null = null;
  private lastResultCount = 0;
  private lastError: string | null = null;
  private rateLimitState: 'ok' | 'limited' | 'unknown' = 'unknown';

  async searchJobs(params: ProviderSearchQuery): Promise<ProviderSearchResult> {
    const sp = new URLSearchParams({ country: 'IN', page: String(params.page ?? 1) });
    if (params.query?.trim()) {
      sp.set('q', params.query.trim());
    }

    const headers: Record<string, string> = {};
    const apiKey = (process.env.HIMALAYAS_API_KEY || '').trim();
    if (apiKey) {
      headers['Authorization'] = `Bearer ${apiKey}`;
    }

    try {
      const res = await fetch(`${HIMALAYAS_SEARCH_URL}?${sp.toString()}`, {
        headers,
        signal: AbortSignal.timeout(8000),
      });

      if (res.status === 429) {
        this.rateLimitState = 'limited';
        this.lastError = 'Rate limit reached (429).';
        return { jobs: [], hasMore: false };
      }

      if (!res.ok) {
        this.lastError = `HTTP ${res.status}`;
        return { jobs: [], hasMore: false };
      }

      const data = (await res.json()) as {
        jobs?: HimalayasRawJob[];
        totalCount?: number;
        currentPage?: number;
        totalPages?: number;
      };

      const jobs = (data.jobs ?? [])
        .map(normalizeHimalayasJob)
        .filter((j): j is CommonJob => Boolean(j));

      const hasMore =
        typeof data.currentPage === 'number' && typeof data.totalPages === 'number'
          ? data.currentPage < data.totalPages
          : false;

      this.lastSuccessAt = new Date().toISOString();
      this.lastResultCount = jobs.length;
      this.lastError = null;
      this.rateLimitState = 'ok';

      return { jobs, hasMore, totalCount: data.totalCount };
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : 'Network error';
      throw err;
    }
  }

  getProviderStatus(): ProviderStatus {
    const hasKey = Boolean((process.env.HIMALAYAS_API_KEY || '').trim());
    return {
      id: this.id,
      name: this.name,
      enabled: true,
      requiresApiKey: false,
      configured: true,
      coverageNote: hasKey
        ? 'Remote jobs API (country=IN, optional key configured).'
        : 'Remote jobs API (country=IN, public tier without key).',
      lastSuccessAt: this.lastSuccessAt,
      lastResultCount: this.lastResultCount,
      lastError: this.lastError,
      rateLimitState: this.rateLimitState,
    };
  }
}
