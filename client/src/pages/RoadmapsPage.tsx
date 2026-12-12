import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Map, Plus, CheckSquare, Square, Trash2, Calendar, Clock } from 'lucide-react';
import { api, ApiError } from '../api/client';
import { useToast } from '../context/ToastContext';
import type { LearningRoadmap, SkillProficiency, TargetJob } from '../types';
import { ConfirmModal } from '../components/ui/ConfirmModal';
import { ErrorStateCard } from '../components/ui/StateBanner';

const PROFICIENCY_OPTIONS: Array<{ value: SkillProficiency; label: string }> = [
  { value: 'not_started', label: 'Not Started' },
  { value: 'beginner', label: 'Beginner' },
  { value: 'intermediate', label: 'Intermediate' },
  { value: 'good', label: 'Good' },
  { value: 'strong', label: 'Strong' },
];

export function RoadmapsPage() {
  const { showToast } = useToast();
  const [searchParams] = useSearchParams();
  const [roadmaps, setRoadmaps] = useState<LearningRoadmap[]>([]);
  const [jobs, setJobs] = useState<TargetJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [pendingDeleteRoadmap, setPendingDeleteRoadmap] = useState<LearningRoadmap | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [targetJobId, setTargetJobId] = useState('');
  const [customSkillsText, setCustomSkillsText] = useState(() => searchParams.get('skills') ?? '');
  const [hoursPerWeek, setHoursPerWeek] = useState(8);
  const [targetDate, setTargetDate] = useState('');
  const [creating, setCreating] = useState(false);

  const loadRoadmaps = () => {
    setLoading(true);
    setLoadError('');
    Promise.all([api.roadmaps.list(), api.jobs.list()])
      .then(([rRes, jRes]) => {
        setRoadmaps(rRes.roadmaps);
        setJobs(jRes.jobs);
      })
      .catch((err) => {
        const msg = err instanceof ApiError ? err.message : 'Failed to load roadmaps.';
        setLoadError(msg);
        showToast(msg, 'error');
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadRoadmaps();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const customSkills = customSkillsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const res = await api.roadmaps.create({
        targetJobId: targetJobId || null,
        customSkills: !targetJobId ? customSkills : undefined,
        hoursPerWeek,
        targetDate,
      });
      setRoadmaps((prev) => [res.roadmap, ...prev]);
      setCustomSkillsText('');
      showToast('Personalized learning roadmap generated!', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to generate roadmap.', 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleToggleTask = async (roadmapId: string, taskId: string, completed: boolean) => {
    try {
      const res = await api.roadmaps.toggleTask(roadmapId, taskId, completed);
      setRoadmaps((prev) => prev.map((r) => (r.id === roadmapId ? res.roadmap : r)));
    } catch {
      showToast('Failed to update task.', 'error');
    }
  };

  const handleProficiency = async (
    roadmapId: string,
    skill: string,
    proficiency: SkillProficiency
  ) => {
    try {
      const res = await api.roadmaps.updateProficiency(roadmapId, skill, proficiency);
      setRoadmaps((prev) => prev.map((r) => (r.id === roadmapId ? res.roadmap : r)));
      showToast(`Updated ${skill} proficiency.`, 'success');
    } catch {
      showToast('Failed to update proficiency.', 'error');
    }
  };

  const confirmDelete = async () => {
    if (!pendingDeleteRoadmap) return;
    setDeleting(true);
    try {
      await api.roadmaps.remove(pendingDeleteRoadmap.id);
      setRoadmaps((prev) => prev.filter((r) => r.id !== pendingDeleteRoadmap.id));
      showToast('Roadmap removed.', 'info');
      setPendingDeleteRoadmap(null);
    } catch {
      showToast('Failed to delete roadmap.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Personalized Learning Roadmaps
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Turn your skill gaps into weekly actionable tasks, exercises, and portfolio projects.
        </p>
      </div>

      {/* Create Roadmap */}
      <form
        onSubmit={handleCreate}
        className="bg-white rounded-xl border border-slate-200 p-5 grid grid-cols-1 md:grid-cols-4 gap-4 items-end"
      >
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Target Job</label>
          <select
            value={targetJobId}
            onChange={(e) => setTargetJobId(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="">Custom Skills</option>
            {jobs.map((j) => (
              <option key={j.id} value={j.id}>
                {j.title} ({j.fitAnalysis.missingCriticalSkills.length} gaps)
              </option>
            ))}
          </select>
        </div>

        {!targetJobId && (
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Skills to Learn (comma-separated)
            </label>
            <input
              type="text"
              value={customSkillsText}
              onChange={(e) => setCustomSkillsText(e.target.value)}
              placeholder="e.g., SQL, Power BI, Excel"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Hours / Week</label>
          <input
            type="number"
            min={2}
            max={40}
            value={hoursPerWeek}
            onChange={(e) => setHoursPerWeek(Number(e.target.value))}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Target Completion Date
          </label>
          <input
            type="date"
            value={targetDate}
            onChange={(e) => setTargetDate(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div className={targetJobId ? 'md:col-span-1' : 'md:col-span-4 flex justify-end'}>
          <button
            type="submit"
            disabled={creating}
            className="w-full md:w-auto inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            <Plus className="h-4 w-4" />
            <span>{creating ? 'Generating...' : 'Generate Roadmap'}</span>
          </button>
        </div>
      </form>

      {loading ? (
        <div className="h-40 bg-slate-200 rounded-xl animate-pulse" />
      ) : loadError ? (
        <ErrorStateCard message={loadError} onRetry={loadRoadmaps} />
      ) : roadmaps.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center">
          <Map className="h-10 w-10 text-slate-300 mx-auto mb-3" />
          <h2 className="text-base font-semibold text-slate-900">No learning roadmaps yet</h2>
          <p className="mt-1 text-sm text-slate-500">
            Select a target job or enter skills above to build your structured weekly study plan.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {roadmaps.map((rm) => (
            <div key={rm.id} className="bg-white rounded-xl border border-slate-200 p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">{rm.title}</h2>
                  <div className="flex flex-wrap items-center gap-4 mt-1 text-xs text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" />
                      {rm.hoursPerWeek} hrs/week
                    </span>
                    {rm.targetDate && (
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3.5 w-3.5" />
                        Target: {rm.targetDate}
                      </span>
                    )}
                    <span className="font-semibold text-indigo-700">
                      {rm.progressPercentage}% tasks completed
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPendingDeleteRoadmap(rm)}
                  aria-label={`Delete roadmap ${rm.title}`}
                  className="self-start p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>

              {/* Progress Bar */}
              <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full bg-indigo-600 rounded-full transition-all"
                  style={{ width: `${rm.progressPercentage}%` }}
                />
              </div>

              {/* Skill Proficiency Tracker */}
              {rm.skillGaps.length > 0 && (
                <div className="rounded-lg border border-slate-200 bg-slate-50/50 p-4 space-y-2.5">
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                    Prioritized Skill Gaps &amp; Self-Assessed Proficiency
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {rm.skillGaps.map((gap) => (
                      <div
                        key={gap.skill}
                        className="bg-white rounded-lg border border-slate-200 p-3 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 truncate">{gap.skill}</p>
                          <p className="text-[11px] text-slate-500">
                            {gap.priority === 'critical' ? 'Critical' : 'Optional'}
                            {gap.demonstratedInAssessments
                              ? ' · Assessed (Verified ≥70%)'
                              : gap.hasInProfile
                                ? ' · Claimed in Profile (Unverified)'
                                : ' · Learning ≠ Proficiency'}
                          </p>
                        </div>
                        <select
                          aria-label={`Proficiency for ${gap.skill}`}
                          value={gap.currentProficiency}
                          onChange={(e) =>
                            handleProficiency(rm.id, gap.skill, e.target.value as SkillProficiency)
                          }
                          className="rounded border border-slate-300 px-2 py-1 text-xs"
                        >
                          {PROFICIENCY_OPTIONS.map((o) => (
                            <option key={o.value} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Weekly Tasks */}
              <div className="space-y-4">
                {rm.weeks.map((week) => (
                  <div key={week.weekNumber} className="rounded-lg border border-slate-200 p-4">
                    <h3 className="text-sm font-bold text-slate-900 mb-3">
                      Week {week.weekNumber} — {week.theme}
                    </h3>
                    <div className="space-y-2.5">
                      {week.tasks.map((task) => (
                        <button
                          key={task.id}
                          type="button"
                          aria-pressed={task.completed}
                          onClick={() => handleToggleTask(rm.id, task.id, !task.completed)}
                          className="w-full text-left flex items-start gap-3 p-2.5 rounded-lg hover:bg-slate-50 transition-colors"
                        >
                          {task.completed ? (
                            <CheckSquare className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                          ) : (
                            <Square className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" />
                          )}
                          <div className="flex-1 min-w-0">
                            <p
                              className={`text-sm font-medium ${
                                task.completed ? 'line-through text-slate-400' : 'text-slate-900'
                              }`}
                            >
                              {task.title}
                            </p>
                            <p className="text-xs text-slate-500 mt-0.5">
                              {task.skill} · {task.type.replace('_', ' ')} · ~{task.estimatedHours}h ·{' '}
                              {task.resourceTip}
                            </p>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmModal
        open={Boolean(pendingDeleteRoadmap)}
        title="Delete Learning Roadmap?"
        description={`Delete "${pendingDeleteRoadmap?.title || ''}"? Progress tracked for its tasks will be removed from this roadmap.`}
        confirmLabel="Delete Roadmap"
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setPendingDeleteRoadmap(null)}
      />
    </div>
  );
}
