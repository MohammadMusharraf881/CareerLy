import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Search,
  RefreshCw,
  Plus,
  Bookmark,
  ExternalLink,
  Scale,
  AlertTriangle,
  MapPin,
  Briefcase,
  ArrowRight,
} from 'lucide-react';
import { api, ApiError } from '../api/client';
import { useToast } from '../context/ToastContext';
import type { DiscoveredJob } from '../types';

export function DiscoverJobsPage() {
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [jobs, setJobs] = useState<DiscoveredJob[]>([]);
  const [total, setTotal] = useState(0);
  const [alternatives, setAlternatives] = useState<string[]>([]);
  const [emptyMessage, setEmptyMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);

  // Filters (default location: India)
  const [query, setQuery] = useState(() => searchParams.get('query') || '');
  const [companyFilter, setCompanyFilter] = useState(() => searchParams.get('company') || '');
  const [location, setLocation] = useState(() => searchParams.get('location') || 'India');
  const [liveLoading, setLiveLoading] = useState(false);
  const [liveJobs, setLiveJobs] = useState<
    Array<{
      id: string;
      provider: string;
      providerLabel: string;
      title: string;
      company: string;
      location: string;
      workplaceType: string;
      employmentType: string | null;
      salaryDisplay: string | null;
      postedAt: string | null;
      sourceUrl: string;
      applicationUrl: string;
      excerpt: string;
    }>
  >([]);
  const [liveProviders, setLiveProviders] = useState<
    Array<{ id: string; name: string; lastResultCount: number; lastError: string | null }>
  >([]);
  const [externalLinks, setExternalLinks] = useState<
    Array<{ platform: string; url: string; label: string }>
  >([]);
  const [experienceLevel, setExperienceLevel] = useState('');
  const [employmentType, setEmploymentType] = useState('');
  const [workArrangement, setWorkArrangement] = useState('');
  const [sortBy, setSortBy] = useState<'match' | 'recent'>('match');

  // Compare selection
  const [compareIds, setCompareIds] = useState<string[]>([]);

  // Import official listing modal
  const [showImport, setShowImport] = useState(false);
  const [impTitle, setImpTitle] = useState('');
  const [impCompany, setImpCompany] = useState('');
  const [impLocation, setImpLocation] = useState('');
  const [impSourceName, setImpSourceName] = useState('Official Company Careers');
  const [impSourceUrl, setImpSourceUrl] = useState('');
  const [impApplyUrl, setImpApplyUrl] = useState('');
  const [impDesc, setImpDesc] = useState('');
  const [importing, setImporting] = useState(false);

  const runSearch = async (overrideLocation?: string) => {
    setLoading(true);
    const activeLoc = overrideLocation !== undefined ? overrideLocation : location;
    try {
      const res = await api.discovery.search({
        query,
        company: companyFilter || undefined,
        location: activeLoc,
        experienceLevel,
        employmentType,
        workArrangement,
        sortBy,
        limit: 25,
      });
      setJobs(res.jobs);
      setTotal(res.total);
      setAlternatives(res.alternatives || []);
      setEmptyMessage(res.emptyMessage || '');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to search jobs.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    runSearch();
  }, [sortBy]);

  const handleLiveIndiaSearch = async () => {
    setLiveLoading(true);
    try {
      const res = await api.discovery.liveSearch({
        query: query || undefined,
        location: location || 'India',
        employmentType: employmentType || undefined,
      });
      setLiveJobs(res.jobs);
      setLiveProviders(res.providers);
      setExternalLinks(res.externalSearchLinks);
      showToast(
        `Live search returned ${res.total} listing(s) (${res.duplicatesRemoved} duplicates removed).`,
        res.total > 0 ? 'success' : 'info'
      );
    } catch {
      showToast('Live India provider search failed. Please retry.', 'error');
    } finally {
      setLiveLoading(false);
    }
  };

  const handleSync = async () => {
    setSyncing(true);
    try {
      const res = await api.discovery.sync(query || undefined, location || undefined);
      const indiaNote = res.indiaCount > 0 ? ` (${res.indiaCount} India)` : '';
      showToast(
        `Synced ${res.syncedCount} listing(s)${indiaNote} from ${res.sourcesChecked.join(' & ')}.`,
        res.syncedCount > 0 ? 'success' : 'info'
      );
      await runSearch();
    } catch {
      showToast('Failed to sync public job feeds.', 'error');
    } finally {
      setSyncing(false);
    }
  };

  const handleImport = async (e: React.FormEvent) => {
    e.preventDefault();
    setImporting(true);
    try {
      const res = await api.discovery.importJob({
        title: impTitle,
        company: impCompany,
        location: impLocation,
        sourceName: impSourceName,
        sourceUrl: impSourceUrl,
        applyUrl: impApplyUrl,
        description: impDesc,
      });
      setJobs((prev) => [res.job, ...prev]);
      setShowImport(false);
      setImpTitle('');
      setImpCompany('');
      setImpLocation('');
      setImpSourceUrl('');
      setImpApplyUrl('');
      setImpDesc('');
      showToast('Official listing normalized and added!', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to import listing.', 'error');
    } finally {
      setImporting(false);
    }
  };

  const handleSave = async (job: DiscoveredJob) => {
    try {
      await api.discovery.saveJob(job.id, { status: 'saved' });
      setJobs((prev) => prev.map((j) => (j.id === job.id ? { ...j, isSaved: true } : j)));
      showToast(`Saved "${job.title}" to your Application Tracker.`, 'success');
    } catch {
      showToast('Failed to save job.', 'error');
    }
  };

  const toggleCompare = (id: string) => {
    setCompareIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Discover Jobs</h1>
          <p className="mt-1 text-sm text-slate-500">
            Search verified public job feeds and official career pages matched against your career profile.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={syncing}
            onClick={handleSync}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
            <span>{syncing ? 'Syncing Feeds...' : 'Sync Live Jobs'}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowImport((s) => !s)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Official Listing</span>
          </button>
        </div>
      </div>

      {/* Import Official Listing Form */}
      {showImport && (
        <form
          onSubmit={handleImport}
          className="bg-white rounded-xl border border-slate-200 p-5 space-y-4"
        >
          <h2 className="text-sm font-semibold text-slate-900">
            Import Opportunity from Official Career Page
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              required
              value={impTitle}
              onChange={(e) => setImpTitle(e.target.value)}
              placeholder="Job Title *"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="text"
              required
              value={impCompany}
              onChange={(e) => setImpCompany(e.target.value)}
              placeholder="Company Name *"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="text"
              value={impLocation}
              onChange={(e) => setImpLocation(e.target.value)}
              placeholder="Location (e.g., Bengaluru / Remote)"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="text"
              required
              value={impSourceName}
              onChange={(e) => setImpSourceName(e.target.value)}
              placeholder="Source Name *"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="url"
              required
              value={impSourceUrl}
              onChange={(e) => setImpSourceUrl(e.target.value)}
              placeholder="Source URL (https://...) *"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="url"
              required
              value={impApplyUrl}
              onChange={(e) => setImpApplyUrl(e.target.value)}
              placeholder="Direct Application URL (https://...) *"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <textarea
            rows={4}
            required
            value={impDesc}
            onChange={(e) => setImpDesc(e.target.value)}
            placeholder="Paste full job description..."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowImport(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={importing}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              {importing ? 'Importing...' : 'Normalize & Save'}
            </button>
          </div>
        </form>
      )}

      {/* Search & Multi-Filters */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          runSearch();
        }}
        className="bg-white rounded-xl border border-slate-200 p-4 space-y-3"
      >
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div className="md:col-span-2 relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search job title, skills, or company..."
              className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm"
            />
          </div>
          <input
            type="text"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="Location (e.g., Bengaluru, Remote)"
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
          >
            Search Jobs
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <select
            aria-label="Experience level"
            value={experienceLevel}
            onChange={(e) => setExperienceLevel(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
          >
            <option value="">All Experience</option>
            <option value="internship">Internship</option>
            <option value="fresher">Fresher</option>
            <option value="0-1">0–1 years</option>
            <option value="1-3">1–3 years</option>
            <option value="3-5">3–5 years</option>
            <option value="5-10">5–10 years</option>
            <option value="10+">10+ years</option>
          </select>

          <select
            aria-label="Employment type"
            value={employmentType}
            onChange={(e) => setEmploymentType(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
          >
            <option value="">All Types</option>
            <option value="full_time">Full-time</option>
            <option value="internship">Internship</option>
            <option value="part_time">Part-time</option>
            <option value="contract">Contract</option>
            <option value="freelance">Freelance</option>
          </select>

          <select
            aria-label="Work arrangement"
            value={workArrangement}
            onChange={(e) => setWorkArrangement(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
          >
            <option value="">Any Arrangement</option>
            <option value="remote">Remote</option>
            <option value="hybrid">Hybrid</option>
            <option value="onsite">On-site</option>
          </select>

          <select
            aria-label="Sort by"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'match' | 'recent')}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
          >
            <option value="match">Sort: Best Profile Match</option>
            <option value="recent">Sort: Most Recent</option>
          </select>
        </div>
      </form>

      {/* External Search Links (Not Scraped) + Live India Provider Search */}
      <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Live India Job Providers &amp; External Search
            </h2>
            <p className="text-xs text-slate-500">
              Queries Youth4work (India), Himalayas (Remote India), Greenhouse &amp; Lever public boards. LinkedIn, Naukri, Indeed &amp; Unstop open directly as external searches (never scraped).
            </p>
          </div>
          <button
            type="button"
            disabled={liveLoading}
            onClick={handleLiveIndiaSearch}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 shrink-0"
          >
            <Search className="h-3.5 w-3.5" />
            {liveLoading ? 'Searching Providers...' : 'Search Live India Feeds'}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-500 font-medium">External search:</span>
          {(externalLinks.length > 0
            ? externalLinks
            : [
                { platform: 'LinkedIn Jobs', url: `https://www.linkedin.com/jobs/search/?keywords=${encodeURIComponent(query || 'software engineer')}&location=${encodeURIComponent(location || 'India')}`, label: 'LinkedIn Jobs' },
                { platform: 'Naukri', url: `https://www.naukri.com/${encodeURIComponent((query || 'software-engineer').toLowerCase().replace(/\s+/g, '-'))}-jobs-in-${encodeURIComponent((location || 'india').toLowerCase().replace(/\s+/g, '-'))}`, label: 'Naukri' },
                { platform: 'Indeed India', url: `https://in.indeed.com/jobs?q=${encodeURIComponent(query || 'software engineer')}&l=${encodeURIComponent(location || 'India')}`, label: 'Indeed India' },
                { platform: 'Unstop', url: `https://unstop.com/jobs?searchTerm=${encodeURIComponent(query || 'software engineer')}`, label: 'Unstop' },
              ]
          ).map((ext) => (
            <a
              key={ext.platform}
              href={ext.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-indigo-300 hover:text-indigo-700"
            >
              {ext.platform} <ExternalLink className="h-3 w-3" />
            </a>
          ))}
        </div>

        {liveProviders.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-1">
            {liveProviders.map((p) => (
              <span
                key={p.id}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium ${
                  p.lastError ? 'bg-amber-50 text-amber-800' : 'bg-emerald-50 text-emerald-700'
                }`}
              >
                {p.name}: {p.lastError ? `error (${p.lastError})` : `${p.lastResultCount} result(s)`}
              </span>
            ))}
          </div>
        )}

        {liveJobs.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
            {liveJobs.slice(0, 10).map((lj) => (
              <div key={lj.id} className="rounded-lg border border-slate-200 p-3 flex flex-col gap-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{lj.title}</p>
                    <p className="text-xs text-slate-600">
                      {lj.company} · {lj.location}
                    </p>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-semibold shrink-0">
                    {lj.providerLabel}
                  </span>
                </div>
                {lj.excerpt && <p className="text-xs text-slate-500 line-clamp-2">{lj.excerpt}</p>}
                <div className="flex items-center justify-between pt-1 text-[11px]">
                  <span className="text-slate-500">
                    {lj.salaryDisplay || lj.employmentType || lj.workplaceType}
                  </span>
                  <a
                    href={lj.applicationUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-indigo-600 font-semibold hover:underline"
                  >
                    Apply at Source <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Compare Bar */}
      {compareIds.length >= 2 && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 flex items-center justify-between">
          <span className="text-sm font-medium text-indigo-900">
            {compareIds.length} jobs selected for comparison
          </span>
          <button
            type="button"
            onClick={() => navigate(`/compare?ids=${compareIds.join(',')}`)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <Scale className="h-3.5 w-3.5" />
            Compare Selected
          </button>
        </div>
      )}

      {/* Results */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <span>
          Showing {jobs.length} of {total} opportunity(ies)
          {companyFilter && (
            <>
              {' '}for <strong>{companyFilter}</strong>{' '}
              <button
                type="button"
                onClick={() => {
                  setCompanyFilter('');
                  navigate('/discover');
                }}
                className="text-indigo-600 hover:underline ml-1"
              >
                (Clear company)
              </button>
            </>
          )}
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          {['Bengaluru', 'Hyderabad', 'Pune', 'Mumbai', 'Delhi NCR', 'Chennai', 'Remote — India', 'All India'].map(
            (hub) => (
              <button
                key={hub}
                type="button"
                onClick={() => {
                  setLocation(hub);
                  runSearch(hub);
                }}
                className={`px-2 py-0.5 rounded-full border text-[11px] font-medium transition-colors ${
                  location === hub
                    ? 'border-indigo-300 bg-indigo-50 text-indigo-700'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-indigo-200 hover:text-indigo-700'
                }`}
              >
                {hub}
              </button>
            )
          )}
        </div>
      </div>

      {loading ? (
        <div className="h-40 bg-slate-200 rounded-xl animate-pulse" />
      ) : jobs.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center space-y-3">
          <Briefcase className="h-10 w-10 text-slate-300 mx-auto" />
          <h2 className="text-base font-semibold text-slate-900">No verified jobs match yet</h2>
          <p className="text-sm text-slate-500 max-w-lg mx-auto">
            {emptyMessage ||
              'Click Sync Live Jobs above to fetch current listings from configured job APIs, or import an official company career link.'}
          </p>
          {alternatives.length > 0 && (
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <span className="text-xs text-slate-500">Try:</span>
              {alternatives.map((alt) => (
                <button
                  key={alt}
                  type="button"
                  onClick={() => {
                    setLocation(alt);
                    runSearch(alt);
                  }}
                  className="rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                >
                  {alt}
                </button>
              ))}
              <Link
                to="/companies"
                className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-700 hover:border-indigo-200"
              >
                Browse India Company Directory
              </Link>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {jobs.map((job) => (
            <div key={job.id} className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      to={`/discover/${job.id}`}
                      className="text-lg font-bold text-slate-900 hover:text-indigo-600"
                    >
                      {job.title}
                    </Link>
                    {job.match && (
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                          job.match.classification === 'strong_match'
                            ? 'bg-emerald-50 text-emerald-700'
                            : job.match.classification === 'potential_match'
                              ? 'bg-indigo-50 text-indigo-700'
                              : 'bg-amber-50 text-amber-800'
                        }`}
                      >
                        {job.match.score}% · {job.match.classification.replace('_', ' ')}
                      </span>
                    )}
                    {job.isFlagged && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 text-xs font-semibold">
                        <AlertTriangle className="h-3 w-3" />
                        Flagged
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-slate-600 mt-0.5">
                    {job.company} &middot;{' '}
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5" />
                      {job.location || 'Remote'}
                    </span>{' '}
                    &middot; <span className="capitalize">{job.workArrangement}</span> &middot;{' '}
                    {job.experienceLevel} yrs
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Source: {job.sourceName} ({job.freshnessStatus})
                    {job.salaryDisplay ? ` · ${job.salaryDisplay}` : ''}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer border border-slate-200 rounded-lg px-2.5 py-1.5">
                    <input
                      type="checkbox"
                      checked={compareIds.includes(job.id)}
                      onChange={() => toggleCompare(job.id)}
                      className="rounded text-indigo-600"
                    />
                    Compare
                  </label>
                  <button
                    type="button"
                    onClick={() => handleSave(job)}
                    disabled={job.isSaved}
                    className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold border ${
                      job.isSaved
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                        : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Bookmark className="h-3.5 w-3.5" />
                    {job.isSaved ? 'Saved' : 'Save'}
                  </button>
                  <Link
                    to={`/discover/${job.id}`}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                  >
                    Intelligence
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>

              {job.match && job.match.whyItMatches.length > 0 && (
                <p className="text-xs text-slate-600 bg-slate-50 rounded-lg px-3 py-2">
                  <strong>Why it fits:</strong> {job.match.whyItMatches[0]}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                <div className="flex flex-wrap gap-1.5">
                  {job.extractedRequirements.requiredSkills.slice(0, 6).map((s) => (
                    <span key={s} className="px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                      {s}
                    </span>
                  ))}
                </div>
                <a
                  href={job.applyUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-indigo-600 font-medium hover:underline"
                >
                  Original Listing <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
