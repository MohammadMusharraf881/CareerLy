import { useEffect, useState } from 'react';
import { Building2, ExternalLink } from 'lucide-react';
import { api } from '../api/client';
import type { CompanyIntel } from '../types';

export function CompaniesPage() {
  const [companies, setCompanies] = useState<CompanyIntel[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.discovery
      .companies()
      .then((res) => setCompanies(res.companies))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
          <Building2 className="h-6 w-6 text-indigo-600" />
          Company Intelligence
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Verified company metadata from discovered job sources. Careerly never fabricates ratings, employee counts, or culture claims.
        </p>
      </div>

      {loading ? (
        <div className="h-40 bg-slate-200 rounded-xl animate-pulse" />
      ) : companies.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center">
          <Building2 className="h-10 w-10 text-slate-300 mx-auto mb-3" />
          <p className="text-sm font-semibold text-slate-900">No companies indexed yet</p>
          <p className="text-xs text-slate-500 mt-1">
            Sync live jobs or import an official listing in Discover Jobs to populate company intelligence.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {companies.map((c) => (
            <div key={c.id} className="bg-white rounded-xl border border-slate-200 p-5 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <h2 className="text-base font-bold text-slate-900">{c.name}</h2>
                <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 text-xs font-semibold">
                  {c.openOpportunitiesCount} open
                </span>
              </div>
              <p className="text-xs text-slate-500">
                {c.industry} {c.location ? `· ${c.location}` : ''}
              </p>
              <p className="text-xs text-slate-600">{c.overview}</p>
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
                <span>Source: {c.sourceName}</span>
                {c.careersUrl && (
                  <a
                    href={c.careersUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-indigo-600 font-medium hover:underline"
                  >
                    Careers <ExternalLink className="h-3 w-3" />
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
