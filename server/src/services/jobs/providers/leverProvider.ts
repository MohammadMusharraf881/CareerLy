import { inferIndianLocationParts, matchesIndianLocationFilter } from '../../indiaLocations.js';
import type { CommonJob, JobProvider, ProviderSearchQuery, ProviderSearchResult, ProviderStatus } from '../types.js';

export interface LeverSiteConfig {
  site: string;
  companyName: string;
}

/**
 * Maintainable registry of public Lever posting site identifiers.
 * Note: Lever does not provide a global cross-company search API.
 */
export const LEVER_SITES: LeverSiteConfig[] = [
  { site: 'meesho', companyName: 'Meesho' },
  { site: 'cred', companyName: 'CRED' },
  { site: 'paytm', companyName: 'Paytm' },
];

interface LeverRawPosting {
  id?: string;
  text?: string;
  hostedUrl?: string;
  applyUrl?: string;
  descriptionPlain?: string;
  createdAt?: number;
  categories?: {
    location?: string;
    commitment?: string;
    team?: string;
  };
  workplaceType?: string;
}

export function normalizeLeverJob(company: string, raw: LeverRawPosting): CommonJob | null {
  const title = (raw.text || '').trim();
  const extId = (raw.id || '').trim();
  const url = (raw.applyUrl || raw.hostedUrl || '').trim();
  if (!title || !extId || !url) return null;

  const locName = (raw.categories?.location || '').trim();
  const locParts = inferIndianLocationParts(locName);
  const desc = (raw.descriptionPlain || '').trim();
  const wp = (raw.workplaceType || '').toLowerCase();
  const workplaceType =
    wp === 'remote' || /remote/i.test(locName)
      ? 'remote'
      : wp === 'hybrid' || /hybrid/i.test(locName)
        ? 'hybrid'
        : wp === 'onsite'
          ? 'onsite'
          : 'unknown';

  return {
    id: `lever:${company.toLowerCase().replace(/[^a-z0-9]/g, '')}:${extId}`,
    externalJobId: extId,
    provider: 'lever',
    providerLabel: 'Lever (Official Postings)',
    title,
    company,
    description: desc,
    excerpt: desc.slice(0, 240),
    location: locName || 'India',
    city: locParts.city || null,
    state: locParts.state || null,
    country: locParts.country,
    workplaceType,
    employmentType: raw.categories?.commitment || null,
    salaryMin: null,
    salaryMax: null,
    salaryCurrency: null,
    salaryPeriod: null,
    salaryDisplay: null,
    experience: null,
    skills: [],
    postedAt: raw.createdAt ? new Date(raw.createdAt).toISOString() : null,
    retrievedAt: new Date().toISOString(),
    expiresAt: null,
    sourceUrl: raw.hostedUrl || url,
    applicationUrl: url,
    status: 'active',
  };
}

export class LeverProvider implements JobProvider {
  readonly id = 'lever' as const;
  readonly name = 'Lever Public Postings';
  private lastSuccessAt: string | null = null;
  private lastResultCount = 0;
  private lastError: string | null = null;

  async searchJobs(params: ProviderSearchQuery): Promise<ProviderSearchResult> {
    const q = (params.query || '').trim().toLowerCase();
    const collected: CommonJob[] = [];
    const siteErrors: string[] = [];

    const results = await Promise.allSettled(
      LEVER_SITES.map(async (entry) => {
        const res = await fetch(
          `https://api.lever.co/v0/postings/${encodeURIComponent(entry.site)}?mode=json`,
          { signal: AbortSignal.timeout(7000) }
        );
        if (!res.ok) {
          throw new Error(`${entry.companyName}: HTTP ${res.status}`);
        }
        const data = (await res.json()) as LeverRawPosting[];
        return (Array.isArray(data) ? data : [])
          .map((j) => normalizeLeverJob(entry.companyName, j))
          .filter((j): j is CommonJob => Boolean(j));
      })
    );

    for (const r of results) {
      if (r.status === 'fulfilled') {
        collected.push(...r.value);
      } else {
        siteErrors.push(r.reason instanceof Error ? r.reason.message : 'Posting fetch failed');
      }
    }

    const filtered = collected.filter((j) => {
      if (params.location && !matchesIndianLocationFilter(
        { location: j.location, city: j.city || '', state: j.state || '', country: j.country, workArrangement: j.workplaceType },
        params.location
      )) {
        return false;
      }
      if (q && !`${j.title} ${j.company} ${j.description}`.toLowerCase().includes(q)) return false;
      return true;
    });

    this.lastSuccessAt = siteErrors.length < results.length ? new Date().toISOString() : this.lastSuccessAt;
    this.lastResultCount = filtered.length;
    this.lastError = siteErrors.length > 0 ? siteErrors.join('; ') : null;

    return { jobs: filtered, hasMore: false };
  }

  getProviderStatus(): ProviderStatus {
    return {
      id: this.id,
      name: this.name,
      enabled: true,
      requiresApiKey: false,
      configured: LEVER_SITES.length > 0,
      coverageNote: `Official public postings (${LEVER_SITES.length} companies configured).`,
      lastSuccessAt: this.lastSuccessAt,
      lastResultCount: this.lastResultCount,
      lastError: this.lastError,
      rateLimitState: 'ok',
    };
  }
}
