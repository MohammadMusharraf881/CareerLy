import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Sparkles, Save, ArrowRight } from 'lucide-react';
import { api } from '../api/client';
import { useToast } from '../context/ToastContext';
import { ErrorStateCard, LoadingSkeleton } from '../components/ui/StateBanner';
import type { DiscoveredJob, JobPreferences } from '../types';

export function RecommendationsPage() {
  const { showToast } = useToast();
  const [recs, setRecs] = useState<{
    strongMatches: DiscoveredJob[];
    goodOpportunities: DiscoveredJob[];
    stretchOpportunities: DiscoveredJob[];
    requiresPreparation: DiscoveredJob[];
    recentlyPosted: DiscoveredJob[];
  } | null>(null);
  const [prefs, setPrefs] = useState<JobPreferences | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [rolesInput, setRolesInput] = useState('');
  const [locsInput, setLocsInput] = useState('');
  const [goalsInput, setGoalsInput] = useState('');
  const [savingPrefs, setSavingPrefs] = useState(false);

  const loadAll = () => {
    setLoading(true);
    setLoadError('');
    Promise.all([api.discovery.recommendations(), api.discovery.getPreferences()])
      .then(([r, p]) => {
        setRecs(r);
        setPrefs(p.preferences);
        setRolesInput(p.preferences.targetRoles.join(', '));
        setLocsInput(p.preferences.preferredLocations.join(', '));
        setGoalsInput(p.preferences.careerGoals);
      })
      .catch(() => {
        setLoadError('Failed to load job recommendations. Please try again.');
        showToast('Failed to load recommendations.', 'error');
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleSavePrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prefs) return;
    setSavingPrefs(true);
    try {
      await api.discovery.savePreferences({
        ...prefs,
        targetRoles: rolesInput.split(',').map((s) => s.trim()).filter(Boolean),
        preferredLocations: locsInput.split(',').map((s) => s.trim()).filter(Boolean),
        careerGoals: goalsInput,
      });
      showToast('Preferences saved! Refreshing recommendations...', 'success');
      loadAll();
    } catch {
      showToast('Failed to save preferences.', 'error');
    } finally {
      setSavingPrefs(false);
    }
  };

  const renderGroup = (title: string, subtitle: string, list: DiscoveredJob[]) => (
    <section className="space-y-3">
      <div>
        <h2 className="text-base font-bold text-slate-900">
          {title} ({list.length})
        </h2>
        <p className="text-xs text-slate-500">{subtitle}</p>
      </div>
      {list.length === 0 ? (
        <p className="text-xs text-slate-500 bg-white rounded-xl border border-slate-200 p-4">
          No listings in this category yet.
        </p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {list.slice(0, 6).map((job) => (
            <div key={job.id} className="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <Link
                    to={`/discover/${job.id}`}
                    className="text-sm font-bold text-slate-900 hover:text-indigo-600"
                  >
                    {job.title}
                  </Link>
                  <p className="text-xs text-slate-500">
                    {job.company} · {job.location || 'Remote'}
                  </p>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 text-xs font-semibold shrink-0">
                  {job.match?.score ?? 0}% match
                </span>
              </div>
              {job.match && (
                <div className="text-xs text-slate-600 space-y-1">
                  {job.match.whyItMatches[0] && <p>✓ {job.match.whyItMatches[0]}</p>}
                  {job.match.whatToImprove[0] && (
                    <p className="text-amber-800">△ {job.match.whatToImprove[0]}</p>
                  )}
                </div>
              )}
              <Link
                to={`/discover/${job.id}`}
                className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline"
              >
                View Intelligence &amp; Readiness <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
          ))}
        </div>
      )}
    </section>
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
          <Sparkles className="h-6 w-6 text-indigo-600" />
          Recommended For You
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Explainable job recommendations based on your skills, experience, projects, and preferences.
        </p>
      </div>

      {/* Preferences Editor */}
      <form
        onSubmit={handleSavePrefs}
        className="bg-white rounded-xl border border-slate-200 p-5 grid grid-cols-1 md:grid-cols-4 gap-3 items-end"
      >
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Target Roles (comma-separated)
          </label>
          <input
            type="text"
            value={rolesInput}
            onChange={(e) => setRolesInput(e.target.value)}
            placeholder="e.g., Data Analyst, Backend Engineer"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Preferred Locations
          </label>
          <input
            type="text"
            value={locsInput}
            onChange={(e) => setLocsInput(e.target.value)}
            placeholder="e.g., Bengaluru, Remote, Pune"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Career Goals</label>
          <input
            type="text"
            value={goalsInput}
            onChange={(e) => setGoalsInput(e.target.value)}
            placeholder="e.g., Transition into product analytics"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <button
          type="submit"
          disabled={savingPrefs}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          <Save className="h-4 w-4" />
          {savingPrefs ? 'Saving...' : 'Update Preferences'}
        </button>
      </form>

      {loading ? (
        <LoadingSkeleton rows={3} />
      ) : loadError || !recs ? (
        <ErrorStateCard message={loadError || 'Unable to load recommendations.'} onRetry={loadAll} />
      ) : (
        <div className="space-y-8">
          {renderGroup(
            'Strong Matches',
            'You demonstrate evidence for most important requirements.',
            recs.strongMatches
          )}
          {renderGroup(
            'Good Opportunities',
            'You satisfy several core requirements with minor gaps.',
            recs.goodOpportunities
          )}
          {renderGroup(
            'Stretch Opportunities',
            'Achievable with targeted preparation or project evidence.',
            recs.stretchOpportunities
          )}
          {renderGroup(
            'Opportunities Requiring Preparation',
            'Meaningful skill gaps detected—use a Learning Roadmap before applying.',
            recs.requiresPreparation
          )}
        </div>
      )}
    </div>
  );
}
