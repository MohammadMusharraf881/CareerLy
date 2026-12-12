import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Building2, ExternalLink, Search, MapPin, ArrowRight } from 'lucide-react';
import { api, ApiError } from '../api/client';
import type { CompanyIntel } from '../types';
import { PageHeader } from '../components/ui/PageHeader';
import { ErrorStateCard, LoadingSkeleton } from '../components/ui/StateBanner';

const CATEGORY_LABELS: Record<string, string> = {
  it_services: 'IT Services & Consulting',
  product_startup: 'Indian Product & Startups',
  global_tech_india: 'Global Tech in India',
  consulting_finance: 'Consulting & Finance',
  other: 'Discovered Employer',
};

const CITY_FILTERS = [
  'Bengaluru',
  'Hyderabad',
  'Pune',
  'Mumbai',
  'Delhi NCR',
  'Gurugram',
  'Noida',
  'Chennai',
  'Kolkata',
  'Remote — India',
];

export function CompaniesPage() {
  const [companies, setCompanies] = useState<CompanyIntel[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [origin, setOrigin] = useState('');
  const [category, setCategory] = useState('');
  const [location, setLocation] = useState('');
  const [hiringOnly, setHiringOnly] = useState(false);

  const loadCompanies = () => {
    setLoading(true);
    setError('');
    api.discovery
      .companies({
        search: search || undefined,
        origin: origin || undefined,
        category: category || undefined,
        location: location || undefined,
        hiringOnly,
      })
      .then((res) => setCompanies(res.companies))
      .catch((err) =>
        setError(err instanceof ApiError ? err.message : 'Failed to load company directory.')
      )
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadCompanies();
  }, [origin, category, location, hiringOnly]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    loadCompanies();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        section="Job Discovery & Tracker"
        title="India Company Directory"
        badge="Curated + Verified"
        description="Recognizable Indian IT firms, startups, global tech giants, and consulting/finance employers operating in India. Active hiring badges appear ONLY when verified non-expired vacancies exist."
      />

      {/* Filter Bar */}
      <form
        onSubmit={handleSearch}
        className="bg-white rounded-xl border border-slate-200 p-4 grid grid-cols-1 md:grid-cols-6 gap-3 items-end"
      >
        <div className="md:col-span-2">
          <label htmlFor="company-search" className="block text-xs font-medium text-slate-700 mb-1">
            Company or Industry
          </label>
          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              id="company-search"
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="e.g., Infosys, Flipkart, Microsoft"
              className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm"
            />
          </div>
        </div>
        <div>
          <label htmlFor="company-origin" className="block text-xs font-medium text-slate-700 mb-1">
            Origin
          </label>
          <select
            id="company-origin"
            value={origin}
            onChange={(e) => setOrigin(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
          >
            <option value="">All Employers</option>
            <option value="indian">Indian Companies</option>
            <option value="global_in_india">Global in India</option>
          </select>
        </div>
        <div>
          <label htmlFor="company-category" className="block text-xs font-medium text-slate-700 mb-1">
            Category
          </label>
          <select
            id="company-category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
          >
            <option value="">All Categories</option>
            <option value="it_services">IT Services</option>
            <option value="product_startup">Product &amp; Startups</option>
            <option value="global_tech_india">Global Tech in India</option>
            <option value="consulting_finance">Consulting &amp; Finance</option>
          </select>
        </div>
        <div>
          <label htmlFor="company-location" className="block text-xs font-medium text-slate-700 mb-1">
            Indian Hub
          </label>
          <select
            id="company-location"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
          >
            <option value="">All Locations</option>
            {CITY_FILTERS.map((city) => (
              <option key={city} value={city}>
                {city}
              </option>
            ))}
          </select>
        </div>
        <button
          type="submit"
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          Search
        </button>

        <div className="md:col-span-6 flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
          <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={hiringOnly}
              onChange={(e) => setHiringOnly(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600"
            />
            Show only companies with verified synced vacancies
          </label>
          <span className="text-slate-500">{companies.length} employer(s) listed</span>
        </div>
      </form>

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : error ? (
        <ErrorStateCard message={error} onRetry={loadCompanies} />
      ) : companies.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center">
          <Building2 className="h-10 w-10 text-slate-300 mx-auto mb-3" />
          <p className="text-sm font-semibold text-slate-900">No matching employers found</p>
          <p className="text-xs text-slate-500 mt-1">
            {hiringOnly
              ? 'No employers currently have synced verified vacancies for these filters. Uncheck "Show only companies with verified synced vacancies" to view official career pages.'
              : 'Try broadening your search query or location filter.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {companies.map((c) => (
            <div key={c.id} className="bg-white rounded-xl border border-slate-200 p-5 flex flex-col gap-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900">{c.name}</h2>
                  <p className="text-[11px] font-medium text-indigo-700 mt-0.5">
                    {CATEGORY_LABELS[c.category || 'other']}
                  </p>
                </div>
                {c.isActivelyHiring ? (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-semibold whitespace-nowrap">
                    {c.openOpportunitiesCount} verified open
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px] font-medium whitespace-nowrap">
                    Directory only
                  </span>
                )}
              </div>

              <p className="text-xs text-slate-600 flex-1">{c.overview}</p>

              {(c.headquarters || c.indianLocations?.length) && (
                <div className="text-[11px] text-slate-500 space-y-1">
                  {c.headquarters && <p>HQ: {c.headquarters}</p>}
                  {c.indianLocations && c.indianLocations.length > 0 && (
                    <p className="flex items-start gap-1">
                      <MapPin className="h-3.5 w-3.5 shrink-0 mt-0.5 text-slate-400" />
                      <span>{c.indianLocations.slice(0, 6).join(', ')}</span>
                    </p>
                  )}
                </div>
              )}

              <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                <Link
                  to={`/discover?company=${encodeURIComponent(c.name)}`}
                  className="inline-flex items-center gap-1 font-medium text-slate-700 hover:text-indigo-600"
                >
                  Check Jobs <ArrowRight className="h-3 w-3" />
                </Link>
                {c.careersUrl && (
                  <a
                    href={c.careersUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-indigo-600 font-semibold hover:underline"
                  >
                    Official Careers <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
