import { useEffect, useState } from 'react';
import { BookOpen, ExternalLink, CheckSquare, Square, Compass, Plus, Trash2 } from 'lucide-react';
import { api, ApiError } from '../api/client';
import { useToast } from '../context/ToastContext';
import { ConfirmModal } from '../components/ui/ConfirmModal';
import { ErrorStateCard, LoadingSkeleton } from '../components/ui/StateBanner';

const TRANSITION_TYPES = [
  'Student to Professional',
  'Non-Technical to Technical Role',
  'Developer to Data Professional',
  'Individual Contributor to Management',
  'Junior to Senior-Level Role',
  'Industry Switch',
  'Return to Work after Career Break',
];

export function LearningAndTransitionPage() {
  const { showToast } = useToast();
  const [resources, setResources] = useState<any[]>([]);
  const [plans, setPlans] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [deletePlanId, setDeletePlanId] = useState<string | null>(null);
  const [deletingPlan, setDeletingPlan] = useState(false);
  const [ytTopic, setYtTopic] = useState('SQL Joins');
  const [ytVideos, setYtVideos] = useState<any[]>([]);
  const [ytNotice, setYtNotice] = useState('');
  const [ytLoading, setYtLoading] = useState(false);

  const [transitionType, setTransitionType] = useState(TRANSITION_TYPES[0]);
  const [currentRole, setCurrentRole] = useState('Software Developer');
  const [targetRole, setTargetRole] = useState('Data Scientist');
  const [creating, setCreating] = useState(false);

  const loadAll = () => {
    setLoading(true);
    setLoadError('');
    Promise.all([api.ecosystem.learningResources(), api.ecosystem.transitions()])
      .then(([rRes, tRes]) => {
        setResources(rRes.resources);
        setPlans(tRes.plans);
      })
      .catch((err) => {
        setLoadError(err instanceof ApiError ? err.message : 'Failed to load learning resources.');
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleToggleResource = async (resId: string, completed: boolean) => {
    try {
      const updated = await api.ecosystem.toggleLearningResource(resId, completed);
      setResources(updated.resources);
    } catch {
      showToast('Failed to update learning resource.', 'error');
    }
  };

  const handleCreateTransition = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const res = await api.ecosystem.createTransition({
        transitionType,
        currentRole,
        targetRole,
      });
      setPlans((prev) => [res.plan, ...prev]);
      showToast('Career transition plan generated!', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to create transition plan.', 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleDeletePlan = async () => {
    if (!deletePlanId) return;
    setDeletingPlan(true);
    try {
      await api.ecosystem.deleteTransition(deletePlanId);
      setPlans((prev) => prev.filter((p) => p.id !== deletePlanId));
      setDeletePlanId(null);
      showToast('Transition plan removed.', 'info');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to delete transition plan.', 'error');
    } finally {
      setDeletingPlan(false);
    }
  };

  const handleSearchYouTube = async (e: React.FormEvent) => {
    e.preventDefault();
    setYtLoading(true);
    try {
      const res = await api.ecosystem.youtubeTutorials(ytTopic);
      setYtVideos(res.videos);
      setYtNotice(res.notice || '');
    } catch {
      showToast('Failed to search YouTube tutorials.', 'error');
    } finally {
      setYtLoading(false);
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          External Learning Resources &amp; Transition Planner
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Verified official documentation &amp; open learning guides paired with structured career transition plans.
        </p>
      </div>

      {/* Transition Planner */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <Compass className="h-5 w-5 text-indigo-600" />
          <h2 className="text-lg font-bold text-slate-900">Career Transition Planner</h2>
        </div>

        <form
          onSubmit={handleCreateTransition}
          className="bg-white rounded-xl border border-slate-200 p-5 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
        >
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Transition Type</label>
            <select
              value={transitionType}
              onChange={(e) => setTransitionType(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              {TRANSITION_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Current Role</label>
            <input
              type="text"
              required
              value={currentRole}
              onChange={(e) => setCurrentRole(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Target Role</label>
            <input
              type="text"
              required
              value={targetRole}
              onChange={(e) => setTargetRole(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={creating}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            Create Transition Plan
          </button>
        </form>

        {plans.map((p) => (
          <div key={p.id} className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
            <div className="flex items-start justify-between">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-indigo-600">
                  {p.transitionType}
                </span>
                <h3 className="text-base font-bold text-slate-900">
                  {p.currentRole} → {p.targetRole}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDeletePlanId(p.id)}
                aria-label="Delete transition plan"
                className="text-slate-400 hover:text-rose-600"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="rounded-lg bg-emerald-50/50 border border-emerald-200 p-3">
                <p className="font-semibold text-emerald-800 mb-1">Transferable Skills</p>
                <p>{p.transferableSkills.join(', ') || 'Domain & communication strengths'}</p>
              </div>
              <div className="rounded-lg bg-amber-50/50 border border-amber-200 p-3">
                <p className="font-semibold text-amber-800 mb-1">Capabilities to Build</p>
                <p>{p.missingSkills.join(', ') || 'None flagged'}</p>
              </div>
            </div>
            <div className="text-xs space-y-1">
              <p className="font-semibold text-slate-700">Milestones:</p>
              <ul className="list-disc list-inside text-slate-600">
                {p.milestones.map((m: string, i: number) => (
                  <li key={i}>{m}</li>
                ))}
              </ul>
            </div>
          </div>
        ))}
      </section>

      {/* External Learning Resources */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <BookOpen className="h-5 w-5 text-indigo-600" />
          <h2 className="text-lg font-bold text-slate-900">
            Verified Official Learning Resources
          </h2>
        </div>

        {loading ? (
          <LoadingSkeleton rows={3} />
        ) : loadError ? (
          <ErrorStateCard message={loadError} onRetry={loadAll} />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {resources.map((r) => (
              <div
                key={r.id}
                className="bg-white rounded-xl border border-slate-200 p-4 flex items-start justify-between gap-3"
              >
                <button
                  type="button"
                  aria-pressed={Boolean(r.completed)}
                  onClick={() => handleToggleResource(r.id, !r.completed)}
                  className="flex items-start gap-3 text-left flex-1 rounded-md hover:bg-slate-50/70 p-1 -m-1"
                >
                  {r.completed ? (
                    <CheckSquare className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <Square className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <p
                      className={`text-sm font-semibold ${
                        r.completed ? 'line-through text-slate-400' : 'text-slate-900'
                      }`}
                    >
                      {r.title}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {r.skill} · {r.provider} · {r.type}
                    </p>
                  </div>
                </button>
                <a
                  href={r.url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs font-semibold text-indigo-600 inline-flex items-center gap-1 shrink-0 hover:underline"
                >
                  Open <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Dynamic YouTube Learning Tutorials (Optional YOUTUBE_API_KEY) */}
      <section className="space-y-4">
        <h2 className="text-lg font-bold text-slate-900">
          Dynamic Video Tutorials (YouTube Data API)
        </h2>
        <form onSubmit={handleSearchYouTube} className="flex gap-2">
          <input
            type="text"
            value={ytTopic}
            onChange={(e) => setYtTopic(e.target.value)}
            placeholder="Search topic (e.g., Power BI DAX, React Hooks)"
            className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
          />
          <button
            type="submit"
            disabled={ytLoading}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
          >
            {ytLoading ? 'Searching...' : 'Find Tutorials'}
          </button>
        </form>
        {ytNotice && <p className="text-xs text-amber-700">{ytNotice}</p>}
        {ytVideos.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {ytVideos.map((v) => (
              <a
                key={v.id}
                href={v.url}
                target="_blank"
                rel="noreferrer"
                className="bg-white rounded-xl border border-slate-200 p-4 hover:border-indigo-300 transition-colors"
              >
                <p className="text-sm font-semibold text-slate-900">{v.title}</p>
                <p className="text-xs text-slate-500 mt-1">{v.channel}</p>
              </a>
            ))}
          </div>
        )}
      </section>

      <ConfirmModal
        open={Boolean(deletePlanId)}
        title="Delete transition plan?"
        description="This removes the selected career transition plan and its milestones permanently."
        confirmLabel="Delete Plan"
        destructive
        busy={deletingPlan}
        onConfirm={handleDeletePlan}
        onCancel={() => setDeletePlanId(null)}
      />
    </div>
  );
}
