import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, Zap, Check, X, GitBranch, ArrowRight } from 'lucide-react';
import { api, ApiError } from '../api/client';
import { useToast } from '../context/ToastContext';
import type { LearningRoadmap } from '../types';

export function ReadinessAndActionsPage() {
  const { showToast } = useToast();
  const [selectedRole, setSelectedRole] = useState('Data Analyst');
  const [availableRoles, setAvailableRoles] = useState<string[]>([
    'Data Analyst',
    'Data Scientist',
    'Software Developer',
    'Frontend Developer',
    'Backend Developer',
    'Business Analyst',
    'Product Analyst',
    'Machine Learning Engineer',
  ]);
  const [readiness, setReadiness] = useState<any>(null);
  const [actions, setActions] = useState<any[]>([]);
  const [roadmaps, setRoadmaps] = useState<LearningRoadmap[]>([]);
  const [evolveRoadmapId, setEvolveRoadmapId] = useState('');
  const [evolveRole, setEvolveRole] = useState('Data Scientist');
  const [evolving, setEvolving] = useState(false);

  const loadReadiness = (role: string) => {
    api.intelligence
      .readiness(role)
      .then((res) => {
        setReadiness(res.readiness);
        if (res.availableRoles.length > 0) setAvailableRoles(res.availableRoles);
      })
      .catch(() => showToast('Failed to evaluate role readiness.', 'error'));
  };

  useEffect(() => {
    loadReadiness(selectedRole);
  }, [selectedRole]);

  useEffect(() => {
    Promise.all([api.intelligence.nextActions(), api.roadmaps.list()])
      .then(([aRes, rRes]) => {
        setActions(aRes.actions);
        setRoadmaps(rRes.roadmaps);
        if (rRes.roadmaps[0]) setEvolveRoadmapId(rRes.roadmaps[0].id);
      })
      .catch(() => {});
  }, []);

  const handleActionState = async (key: string, status: 'completed' | 'dismissed') => {
    try {
      const res = await api.intelligence.setActionState(key, status);
      setActions(res.actions);
      showToast(`Action marked as ${status}.`, 'success');
    } catch {
      showToast('Failed to update action.', 'error');
    }
  };

  const handleEvolve = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evolveRoadmapId) return;
    setEvolving(true);
    try {
      const res = await api.intelligence.evolveRoadmap(evolveRoadmapId, evolveRole);
      setRoadmaps((prev) => prev.map((r) => (r.id === res.roadmap.id ? res.roadmap : r)));
      showToast(`Roadmap evolved to ${evolveRole} while preserving completed tasks!`, 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to evolve roadmap.', 'error');
    } finally {
      setEvolving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Career Readiness &amp; Next-Best-Action Engine
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Evaluate evidence-based readiness for target roles, act on prioritized recommendations, and evolve your roadmaps as goals shift.
        </p>
      </div>

      {/* Role Readiness */}
      <section className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-indigo-600" />
            <h2 className="text-base font-bold text-slate-900">Role-Specific Readiness</h2>
          </div>
          <select
            aria-label="Target role"
            value={selectedRole}
            onChange={(e) => setSelectedRole(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium"
          >
            {availableRoles.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>

        {readiness && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <span className="px-3 py-1 rounded-full bg-indigo-50 text-indigo-800 text-sm font-bold">
                {readiness.classification}
              </span>
              <span className="text-xs text-slate-500">
                Evidence Index: {readiness.evidencePoints}/100 · Learning Tasks:{' '}
                {readiness.learningTasksCompleted} · Assessment Avg:{' '}
                {readiness.assessmentAvgAccuracy ?? 'N/A'}%
              </span>
            </div>

            <div className="flex flex-wrap gap-2 text-[11px]">
              <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-medium">
                Assessed: {readiness.assessedMatched?.length ?? 0}
              </span>
              <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 font-medium">
                Project-Evidenced: {readiness.projectEvidenced?.length ?? 0}
              </span>
              <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
                Claimed Only: {readiness.claimedMatched?.length ?? 0}
              </span>
              <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 font-medium">
                Learning Completed (Unverified): {readiness.learningOnlySkills?.length ?? 0}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="rounded-lg bg-emerald-50/50 border border-emerald-200 p-3.5 space-y-1">
                <p className="font-semibold text-emerald-800">Supporting Strengths</p>
                {readiness.strengths.length === 0 ? (
                  <p className="text-slate-600">No role-specific evidence recorded yet.</p>
                ) : (
                  readiness.strengths.map((s: string) => <p key={s}>✓ {s}</p>)
                )}
              </div>
              <div className="rounded-lg bg-amber-50/50 border border-amber-200 p-3.5 space-y-1">
                <p className="font-semibold text-amber-800">Remaining Gaps</p>
                {readiness.gaps.length === 0 ? (
                  <p className="text-emerald-700">No major gaps detected for this benchmark.</p>
                ) : (
                  readiness.gaps.map((g: string) => <p key={g}>△ {g}</p>)
                )}
              </div>
            </div>
            <p className="text-[11px] text-slate-500 italic">{readiness.disclaimer}</p>
          </div>
        )}
      </section>

      {/* Next-Best-Action Engine */}
      <section className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Zap className="h-5 w-5 text-indigo-600" />
          <h2 className="text-base font-bold text-slate-900">
            Intelligent Next-Best Actions ({actions.length})
          </h2>
        </div>

        {actions.length === 0 ? (
          <p className="text-sm text-slate-500">
            All current recommendations are completed or dismissed!
          </p>
        ) : (
          <div className="space-y-3">
            {actions.map((a) => (
              <div
                key={a.key}
                className="rounded-xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-bold uppercase">
                      {a.priority}
                    </span>
                    <span className="text-[11px] text-slate-400">{a.supportingData}</span>
                  </div>
                  <p className="text-sm font-semibold text-slate-900 mt-1">{a.title}</p>
                  <p className="text-xs text-slate-600 mt-0.5">{a.reason}</p>
                  {Array.isArray(a.supportingEvidence) && a.supportingEvidence.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {a.supportingEvidence.map((ev: string) => (
                        <span
                          key={ev}
                          className="text-[10px] px-1.5 py-0.5 rounded bg-slate-50 border border-slate-200 text-slate-600"
                        >
                          {ev}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Link
                    to={a.path}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                  >
                    {a.cta} <ArrowRight className="h-3 w-3" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => handleActionState(a.key, 'completed')}
                    aria-label="Mark completed"
                    className="p-1.5 rounded-lg border border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                  >
                    <Check className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleActionState(a.key, 'dismissed')}
                    aria-label="Dismiss action"
                    className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Roadmap Evolution */}
      {roadmaps.length > 0 && (
        <form
          onSubmit={handleEvolve}
          className="bg-white rounded-xl border border-slate-200 p-6 space-y-3"
        >
          <div className="flex items-center gap-2">
            <GitBranch className="h-5 w-5 text-indigo-600" />
            <h2 className="text-base font-bold text-slate-900">Career Roadmap Evolution</h2>
          </div>
          <p className="text-xs text-slate-500">
            Transitioning to a new target role? Evolve your existing roadmap to preserve completed transferable tasks and add new role-specific gaps.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <select
              aria-label="Select roadmap to evolve"
              value={evolveRoadmapId}
              onChange={(e) => setEvolveRoadmapId(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              {roadmaps.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.title} ({r.progressPercentage}%)
                </option>
              ))}
            </select>
            <select
              aria-label="New target role"
              value={evolveRole}
              onChange={(e) => setEvolveRole(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              {availableRoles.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={evolving}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              {evolving ? 'Evolving...' : 'Evolve Roadmap'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
