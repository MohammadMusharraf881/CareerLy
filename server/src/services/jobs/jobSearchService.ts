import { normalizeLocationQuery } from '../indiaLocations.js';
import { Youth4workProvider } from './providers/youth4workProvider.js';
import { HimalayasProvider } from './providers/himalayasProvider.js';
import { GreenhouseProvider } from './providers/greenhouseProvider.js';
import { LeverProvider } from './providers/leverProvider.js';
import type {
  CommonJob,
  ExternalSearchLink,
  JobProvider,
  ProviderSearchQuery,
  ProviderStatus,
} from './types.js';

const CACHE_TTL_MS = 5 * 60 * 1000;

interface CacheEntry {
  expiresAt: number;
  data: UnifiedSearchResponse;
}

export interface UnifiedSearchResponse {
  jobs: CommonJob[];
  total: number;
  duplicatesRemoved: number;
  providers: ProviderStatus[];
  externalSearchLinks: ExternalSearchLink[];
  cached: boolean;
  retrievedAt: string;
}

const providers: JobProvider[] = [
  new Youth4workProvider(),
  new HimalayasProvider(),
  new GreenhouseProvider(),
  new LeverProvider(),
];

const searchCache = new Map<string, CacheEntry>();

export function buildExternalSearchLinks(query?: string, location?: string): ExternalSearchLink[] {
  const kw = query?.trim() || 'software engineer';
  const loc = location?.trim() ? normalizeLocationQuery(location) : 'India';
  const encKw = encodeURIComponent(kw);
  const encLoc = encodeURIComponent(loc);
  const slugKw = kw.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const slugLoc = loc.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

  return [
    {
      platform: 'LinkedIn Jobs',
      url: `https://www.linkedin.com/jobs/search/?keywords=${encKw}&location=${encLoc}`,
      label: `Search LinkedIn for ${kw} in ${loc}`,
    },
    {
      platform: 'Naukri',
      url: `https://www.naukri.com/${slugKw}-jobs-in-${slugLoc || 'india'}`,
      label: `Search Naukri for ${kw} in ${loc}`,
    },
    {
      platform: 'Indeed India',
      url: `https://in.indeed.com/jobs?q=${encKw}&l=${encLoc}`,
      label: `Search Indeed India for ${kw} in ${loc}`,
    },
    {
      platform: 'Unstop',
      url: `https://unstop.com/jobs?searchTerm=${encKw}`,
      label: `Search Unstop for ${kw}`,
    },
  ];
}

export function deduplicateCommonJobs(jobs: CommonJob[]): { jobs: CommonJob[]; duplicatesRemoved: number } {
  const seenProviderKey = new Set<string>();
  const seenUrl = new Set<string>();
  const unique: CommonJob[] = [];
  let duplicatesRemoved = 0;

  for (const job of jobs) {
    const pKey = `${job.provider}:${job.externalJobId}`;
    const urlKey = job.applicationUrl.toLowerCase().replace(/\/$/, '');
    if (seenProviderKey.has(pKey) || seenUrl.has(urlKey)) {
      duplicatesRemoved += 1;
      continue;
    }
    seenProviderKey.add(pKey);
    seenUrl.add(urlKey);
    unique.push(job);
  }

  return { jobs: unique, duplicatesRemoved };
}

export function getAllProviderStatuses(): ProviderStatus[] {
  return providers.map((p) => p.getProviderStatus());
}

export async function searchUnifiedIndianJobs(
  params: ProviderSearchQuery = {},
  options: { skipCache?: boolean; providerList?: JobProvider[] } = {}
): Promise<UnifiedSearchResponse> {
  const effectiveLocation = params.location?.trim() || 'India';
  const normalizedParams: ProviderSearchQuery = {
    ...params,
    location: effectiveLocation,
  };
  const cacheKey = JSON.stringify(normalizedParams);

  if (!options.skipCache && !options.providerList) {
    const hit = searchCache.get(cacheKey);
    if (hit && hit.expiresAt > Date.now()) {
      return { ...hit.data, cached: true };
    }
  }

  const activeProviders = options.providerList ?? providers;
  const settled = await Promise.allSettled(
    activeProviders.map((p) => p.searchJobs(normalizedParams))
  );

  const collected: CommonJob[] = [];
  for (const res of settled) {
    if (res.status === 'fulfilled') {
      collected.push(...res.value.jobs);
    }
  }

  const { jobs: deduped, duplicatesRemoved } = deduplicateCommonJobs(collected);
  deduped.sort((a, b) => {
    const aIndia = a.country === 'India' ? 1 : 0;
    const bIndia = b.country === 'India' ? 1 : 0;
    if (bIndia !== aIndia) return bIndia - aIndia;
    const aTime = a.postedAt ? new Date(a.postedAt).getTime() : 0;
    const bTime = b.postedAt ? new Date(b.postedAt).getTime() : 0;
    return bTime - aTime;
  });

  const payload: UnifiedSearchResponse = {
    jobs: deduped,
    total: deduped.length,
    duplicatesRemoved,
    providers: activeProviders.map((p) => p.getProviderStatus()),
    externalSearchLinks: buildExternalSearchLinks(params.query, effectiveLocation),
    cached: false,
    retrievedAt: new Date().toISOString(),
  };

  if (!options.providerList) {
    searchCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, data: payload });
  }
  return payload;
}
