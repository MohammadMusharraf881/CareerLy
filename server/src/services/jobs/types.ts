export type JobProviderId = 'youth4work' | 'himalayas' | 'greenhouse' | 'lever';

export type WorkplaceType = 'onsite' | 'hybrid' | 'remote' | 'unknown';

export interface CommonJob {
  id: string;
  externalJobId: string;
  provider: JobProviderId;
  providerLabel: string;
  title: string;
  company: string;
  description: string;
  excerpt: string;
  location: string;
  city: string | null;
  state: string | null;
  country: string;
  workplaceType: WorkplaceType;
  employmentType: string | null;
  salaryMin: number | null;
  salaryMax: number | null;
  salaryCurrency: string | null;
  salaryPeriod: string | null;
  salaryDisplay: string | null;
  experience: string | null;
  skills: string[];
  postedAt: string | null;
  retrievedAt: string;
  expiresAt: string | null;
  sourceUrl: string;
  applicationUrl: string;
  status: 'active' | 'expired' | 'unknown';
}

export interface ProviderSearchQuery {
  query?: string;
  location?: string;
  employmentType?: string;
  page?: number;
  limit?: number;
}

export interface ProviderSearchResult {
  jobs: CommonJob[];
  hasMore: boolean;
  totalCount?: number;
}

export interface ProviderStatus {
  id: JobProviderId;
  name: string;
  enabled: boolean;
  requiresApiKey: boolean;
  configured: boolean;
  coverageNote: string;
  lastSuccessAt: string | null;
  lastResultCount: number;
  lastError: string | null;
  rateLimitState: 'ok' | 'limited' | 'unknown';
}

export interface JobProvider {
  readonly id: JobProviderId;
  readonly name: string;
  searchJobs(params: ProviderSearchQuery): Promise<ProviderSearchResult>;
  getProviderStatus(): ProviderStatus;
}

export interface ExternalSearchLink {
  platform: 'LinkedIn Jobs' | 'Naukri' | 'Indeed India' | 'Unstop';
  url: string;
  label: string;
}
