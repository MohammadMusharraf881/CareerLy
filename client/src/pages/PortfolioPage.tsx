import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Globe, Lock, Save, ExternalLink } from 'lucide-react';
import { api, ApiError } from '../api/client';
import { useToast } from '../context/ToastContext';

const VISIBILITY_FIELDS = [
  ['showSummary', 'Professional Summary'],
  ['showExperience', 'Work Experience'],
  ['showProjects', 'Projects'],
  ['showSkills', 'Skills'],
  ['showEducation', 'Education'],
  ['showCertifications', 'Certifications'],
  ['showAchievements', 'Achievements'],
] as const;

export function PortfolioPage() {
  const { showToast } = useToast();
  const [portfolio, setPortfolio] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.ecosystem
      .getPortfolio()
      .then((res) => setPortfolio(res.portfolio))
      .catch(() => showToast('Failed to load portfolio settings.', 'error'))
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!portfolio) return;
    setSaving(true);
    try {
      const res = await api.ecosystem.updatePortfolio(portfolio);
      setPortfolio(res.portfolio);
      showToast('Career portfolio settings saved!', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to save portfolio.', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading || !portfolio) {
    return <div className="h-40 bg-slate-200 rounded-xl animate-pulse" />;
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Career Portfolio &amp; Showcase
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Share selected sections of your Careerly profile publicly. Private applications, interviews, and analytics are never exposed.
          </p>
        </div>
        {portfolio.isPublic && (
          <Link
            to={`/p/${portfolio.slug}`}
            target="_blank"
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            View Public Showcase <ExternalLink className="h-3.5 w-3.5" />
          </Link>
        )}
      </div>

      <form onSubmit={handleSave} className="bg-white rounded-xl border border-slate-200 p-6 space-y-5">
        <div className="flex items-center justify-between rounded-lg border border-slate-200 p-4 bg-slate-50/50">
          <div className="flex items-center gap-3">
            {portfolio.isPublic ? (
              <Globe className="h-5 w-5 text-emerald-600" />
            ) : (
              <Lock className="h-5 w-5 text-slate-500" />
            )}
            <div>
              <p className="text-sm font-semibold text-slate-900">
                {portfolio.isPublic ? 'Public Showcase Enabled' : 'Private (Not Shared Publicly)'}
              </p>
              <p className="text-xs text-slate-500">
                Toggle public visibility anytime.
              </p>
            </div>
          </div>
          <input
            type="checkbox"
            aria-label="Enable public portfolio"
            checked={portfolio.isPublic}
            onChange={(e) => setPortfolio({ ...portfolio, isPublic: e.target.checked })}
            className="h-5 w-5 rounded text-indigo-600"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Shareable URL Slug</label>
            <input
              type="text"
              value={portfolio.slug}
              onChange={(e) => setPortfolio({ ...portfolio, slug: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <p className="text-[11px] text-slate-400 mt-1">/p/{portfolio.slug}</p>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Professional Headline</label>
            <input
              type="text"
              value={portfolio.headline}
              onChange={(e) => setPortfolio({ ...portfolio, headline: e.target.value })}
              placeholder="e.g., Full-Stack Developer | Python & React"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
            Section Visibility Controls
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {VISIBILITY_FIELDS.map(([key, label]) => (
              <label
                key={key}
                className="flex items-center justify-between rounded-lg border border-slate-200 p-3 text-sm cursor-pointer"
              >
                <span className="text-slate-800">{label}</span>
                <input
                  type="checkbox"
                  checked={Boolean(portfolio.visibility[key])}
                  onChange={(e) =>
                    setPortfolio({
                      ...portfolio,
                      visibility: { ...portfolio.visibility, [key]: e.target.checked },
                    })
                  }
                  className="h-4 w-4 rounded text-indigo-600"
                />
              </label>
            ))}
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          <Save className="h-4 w-4" />
          {saving ? 'Saving...' : 'Save Portfolio Settings'}
        </button>
      </form>
    </div>
  );
}
