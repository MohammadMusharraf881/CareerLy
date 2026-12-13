import { inferIndianLocationParts, matchesIndianLocationFilter } from '../../indiaLocations.js';
import type { CommonJob, JobProvider, ProviderSearchQuery, ProviderSearchResult, ProviderStatus } from '../types.js';

export interface GreenhouseBoardConfig {
  boardToken: string;
  companyName: string;
}

/**
 * Maintainable registry of public Greenhouse job-board tokens.
 * Add tokens only after confirming they are active public boards.
 */
export const GREENHOUSE_BOARDS: GreenhouseBoardConfig[] = [
  { boardToken: 'razorpaysoftwareprivatelimited', companyName: 'Razorpay' },
  { boardToken: 'groww', companyName: 'Groww' },
  { boardToken: 'phonepe', companyName: 'PhonePe' },
];

interface GreenhouseRawJob {
  id?: number | string;
  title?: string;
  absolute_url?: string;
  location?: { name?: string };
  updated_at?: string;
  content?: string;
}

function stripTags(raw: string): string {
  return raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

export function normalizeGreenhouseJob(company: string, raw: GreenhouseRawJob): CommonJob | null {
  const title = (raw.title || '').trim();
  const extId = String(raw.id ?? '').trim();
  const url = (raw.absolute_url || '').trim();
  if (!title || !extId || !url) return null;

  const locName = (raw.location?.name || '').trim();
  const locParts = inferIndianLocationParts(locName);
  const desc = stripTags(raw.content || '');
  const isRemote = /remote/i.test(locName);
  const isHybrid = /hybrid/i.test(locName);

  return {
    id: `greenhouse:${company.toLowerCase().replace(/[^a-z0-9]/g, '')}:${extId}`,
    externalJobId: extId,
    provider: 'greenhouse',
    providerLabel: 'Greenhouse (Official Board)',
    title,
    company,
    description: desc,
    excerpt: desc.slice(0, 240),
    location: locName || 'India',
    city: locParts.city || null,
    state: locParts.state || null,
    country: locParts.country,
    workplaceType: isRemote ? 'remote' : isHybrid ? 'hybrid' : 'onsite',
    employmentType: null,
    salaryMin: null,
    salaryMax: null,
    salaryCurrency: null,
    salaryPeriod: null,
    salaryDisplay: null,
    experience: null,
    skills: [],
    postedAt: raw.updated_at ? new Date(raw.updated_at).toISOString() : null,
    retrievedAt: new Date().toISOString(),
    expiresAt: null,
    sourceUrl: url,
    applicationUrl: url,
    status: 'active',
  };
}

export class GreenhouseProvider implements JobProvider {
  readonly id = 'greenhouse' as const;
  readonly name = 'Greenhouse Public Boards';
  private lastSuccessAt: string | null = null;
  private lastResultCount = 0;
  private lastError: string | null = null;

  async searchJobs(params: ProviderSearchQuery): Promise<ProviderSearchResult> {
    const q = (params.query || '').trim().toLowerCase();
    const collected: CommonJob[] = [];
    const boardErrors: string[] = [];

    const results = await Promise.allSettled(
      GREENHOUSE_BOARDS.map(async (board) => {
        const res = await fetch(
          `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(board.boardToken)}/jobs`,
          { signal: AbortSignal.timeout(7000) }
        );
        if (!res.ok) {
          throw new Error(`${board.companyName}: HTTP ${res.status}`);
        }
        const data = (await res.json()) as { jobs?: GreenhouseRawJob[] };
        return (data.jobs ?? [])
          .map((j) => normalizeGreenhouseJob(board.companyName, j))
          .filter((j): j is CommonJob => Boolean(j));
      })
    );

    for (const r of results) {
      if (r.status === 'fulfilled') {
        collected.push(...r.value);
      } else {
        boardErrors.push(r.reason instanceof Error ? r.reason.message : 'Board fetch failed');
      }
    }

    const filtered = collected.filter((j) => {
      const indiaOk = j.country === 'India' || !params.location || matchesIndianLocationFilter(
        { location: j.location, city: j.city || '', state: j.state || '', country: j.country, workArrangement: j.workplaceType },
        params.location
      );
      if (!indiaOk) return false;
      if (params.location && !matchesIndianLocationFilter(
        { location: j.location, city: j.city || '', state: j.state || '', country: j.country, workArrangement: j.workplaceType },
        params.location
      )) {
        return false;
      }
      if (q && !`${j.title} ${j.company} ${j.description}`.toLowerCase().includes(q)) return false;
      return true;
    });

    this.lastSuccessAt = boardErrors.length < results.length ? new Date().toISOString() : this.lastSuccessAt;
    this.lastResultCount = filtered.length;
    this.lastError = boardErrors.length > 0 ? boardErrors.join('; ') : null;

    return { jobs: filtered, hasMore: false };
  }

  getProviderStatus(): ProviderStatus {
    return {
      id: this.id,
      name: this.name,
      enabled: true,
      requiresApiKey: false,
      configured: GREENHOUSE_BOARDS.length > 0,
      coverageNote: `Official public boards (${GREENHOUSE_BOARDS.length} companies configured).`,
      lastSuccessAt: this.lastSuccessAt,
      lastResultCount: this.lastResultCount,
      lastError: this.lastError,
      rateLimitState: 'ok',
    };
  }
}
