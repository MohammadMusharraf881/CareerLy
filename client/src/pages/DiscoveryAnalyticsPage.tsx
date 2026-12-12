import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BarChart3, ArrowRight } from 'lucide-react';
import { api, ApiError } from '../api/client';
import { ErrorStateCard, LoadingSkeleton } from '../components/ui/StateBanner';

export function DiscoveryAnalyticsPage() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadData = () => {
    setLoading(true);
    setError('');
    api.discovery
      .analytics()
      .then(setData)
      .catch((err) =>
        setError(err instanceof ApiError ? err.message : 'Unable to load discovery analytics.')
      )
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
  }, []);

  if (loading) {
    return <LoadingSkeleton rows={4} />;
  }
  if (error || !data) {
    return (
      <ErrorStateCard
        message={error || 'Unable to load discovery analytics.'}
        onRetry={loadData}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <BarChart3 className="h-6 w-6 text-indigo-600" />
            Job Discovery Metrics
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Real activity metrics from your discovered, viewed, saved, and applied opportunities.
          </p>
        </div>
        <Link
          to="/career-analytics"
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 self-start"
        >
          <span>Full Career &amp; Funnel Analytics</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-xs text-slate-500">Jobs Discovered</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">{data.jobsDiscovered}</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-xs text-slate-500">Jobs Viewed</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">{data.jobsViewed}</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-xs text-slate-500">Jobs Saved</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">{data.jobsSaved}</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-xs text-slate-500">Jobs Applied</p>
          <p className="text-2xl font-bold text-indigo-600 mt-1">{data.jobsApplied}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-2.5">
          <h2 className="text-sm font-semibold text-slate-900">Most Common Required Skills</h2>
          {data.mostCommonRequiredSkills.length === 0 ? (
            <p className="text-xs text-slate-500">No discovered jobs analyzed yet.</p>
          ) : (
            <div className="space-y-1.5 text-xs">
              {data.mostCommonRequiredSkills.map((s: any) => (
                <div key={s.name} className="flex items-center justify-between">
                  <span className="font-medium text-slate-700">{s.name}</span>
                  <span className="text-slate-500">{s.count} job(s)</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-2.5">
          <h2 className="text-sm font-semibold text-slate-900">Most Common Missing Skills</h2>
          {data.mostCommonMissingSkills.length === 0 ? (
            <p className="text-xs text-slate-500">No missing skills flagged across discovered jobs.</p>
          ) : (
            <div className="space-y-1.5 text-xs">
              {data.mostCommonMissingSkills.map((s: any) => (
                <div key={s.name} className="flex items-center justify-between">
                  <span className="font-medium text-amber-800">{s.name}</span>
                  <span className="text-slate-500">{s.count} job(s)</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
