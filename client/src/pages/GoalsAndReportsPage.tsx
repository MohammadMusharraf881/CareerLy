import { useEffect, useState } from 'react';
import { Flag, Plus, CheckSquare, Square, Trash2, Download, Shield } from 'lucide-react';
import { api, ApiError } from '../api/client';
import { useToast } from '../context/ToastContext';
import { ConfirmModal } from '../components/ui/ConfirmModal';
import { ErrorStateCard, LoadingSkeleton } from '../components/ui/StateBanner';

export function GoalsAndReportsPage() {
  const { showToast } = useToast();
  const [goals, setGoals] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [pendingDeleteGoal, setPendingDeleteGoal] = useState<any>(null);
  const [deleting, setDeleting] = useState(false);

  const [title, setTitle] = useState('');
  const [targetRole, setTargetRole] = useState('Data Analyst');
  const [targetDate, setTargetDate] = useState('');
  const [milestonesText, setMilestonesText] = useState('');
  const [creating, setCreating] = useState(false);

  const [reportPeriod, setReportPeriod] = useState<'7d' | '30d' | '90d' | 'all'>('30d');
  const [reportPreview, setReportPreview] = useState<{ markdown: string; filename: string } | null>(
    null
  );
  const [includeInTrends, setIncludeInTrends] = useState(true);

  const loadData = () => {
    setLoading(true);
    setLoadError('');
    Promise.all([api.intelligence.goals(), api.intelligence.getPrivacy()])
      .then(([gRes, pRes]) => {
        setGoals(gRes.goals);
        setIncludeInTrends(pRes.privacy.includeInTrends);
      })
      .catch((err) => {
        const msg = err instanceof ApiError ? err.message : 'Failed to load goals & reports.';
        setLoadError(msg);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCreateGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const res = await api.intelligence.createGoal({
        title,
        targetRole,
        targetDate,
        milestones: milestonesText.split(',').map((s) => s.trim()).filter(Boolean),
      });
      setGoals((prev) => [res.goal, ...prev]);
      setTitle('');
      setMilestonesText('');
      showToast('Career goal created!', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to create goal.', 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleToggleMilestone = async (goalId: string, mId: string, completed: boolean) => {
    try {
      const res = await api.intelligence.toggleMilestone(goalId, mId, completed);
      setGoals((prev) => prev.map((g) => (g.id === goalId ? res.goal : g)));
    } catch {
      showToast('Failed to update milestone.', 'error');
    }
  };

  const confirmDeleteGoal = async () => {
    if (!pendingDeleteGoal) return;
    setDeleting(true);
    try {
      await api.intelligence.deleteGoal(pendingDeleteGoal.id);
      setGoals((prev) => prev.filter((g) => g.id !== pendingDeleteGoal.id));
      showToast('Goal deleted.', 'info');
      setPendingDeleteGoal(null);
    } catch {
      showToast('Failed to delete goal.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleGenerateReport = async () => {
    try {
      const res = await api.intelligence.report(reportPeriod);
      setReportPreview({ markdown: res.markdown, filename: res.filename });
    } catch {
      showToast('Failed to generate report.', 'error');
    }
  };

  const handleDownloadReport = () => {
    if (!reportPreview) return;
    const blob = new Blob([reportPreview.markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = reportPreview.filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePrivacyToggle = async (nextVal: boolean) => {
    const prev = includeInTrends;
    setIncludeInTrends(nextVal);
    try {
      await api.intelligence.updatePrivacy({ includeInTrends: nextVal, defaultPeriod: reportPeriod });
      showToast('Analytics privacy preference updated.', 'success');
    } catch {
      setIncludeInTrends(prev);
      showToast('Failed to update privacy preference.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Career Goals, Milestones &amp; Growth Reports
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Set long-term career goals, track milestones, export growth reports, and control analytics privacy.
        </p>
      </div>

      {/* Create Goal */}
      <form
        onSubmit={handleCreateGoal}
        className="bg-white rounded-xl border border-slate-200 p-5 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
      >
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Goal Title *</label>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g., Land a Data Analyst Role"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Target Role</label>
          <input
            type="text"
            value={targetRole}
            onChange={(e) => setTargetRole(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Target Date</label>
          <input
            type="date"
            value={targetDate}
            onChange={(e) => setTargetDate(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div className="sm:col-span-3">
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Milestones (comma-separated)
          </label>
          <input
            type="text"
            value={milestonesText}
            onChange={(e) => setMilestonesText(e.target.value)}
            placeholder="e.g., Complete SQL roadmap, Build Power BI project, Apply to 10 roles"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <button
          type="submit"
          disabled={creating}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" />
          Add Goal
        </button>
      </form>

      {/* Goals List */}
      {loading ? (
        <LoadingSkeleton rows={2} />
      ) : loadError ? (
        <ErrorStateCard message={loadError} onRetry={loadData} />
      ) : (
      <div className="space-y-3">
        {goals.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-6 text-center text-sm text-slate-500">
            No career goals created yet. Add a target role and milestones above to track your progress.
          </div>
        ) : goals.map((g) => (
          <div key={g.id} className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <Flag className="h-4 w-4 text-indigo-600" />
                  <h2 className="text-base font-bold text-slate-900">{g.title}</h2>
                  <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 text-xs font-semibold">
                    {g.progressPercentage}%
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  {g.targetRole} {g.targetDate ? `· Target: ${g.targetDate}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPendingDeleteGoal(g)}
                aria-label={`Delete goal ${g.title}`}
                className="text-slate-400 hover:text-rose-600 p-1"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-1.5">
              {g.milestones.map((m: any) => (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={m.completed}
                  onClick={() => handleToggleMilestone(g.id, m.id, !m.completed)}
                  className="w-full text-left flex items-center gap-2 text-sm hover:bg-slate-50 p-1.5 rounded"
                >
                  {m.completed ? (
                    <CheckSquare className="h-4 w-4 text-emerald-600 shrink-0" />
                  ) : (
                    <Square className="h-4 w-4 text-slate-400 shrink-0" />
                  )}
                  <span className={m.completed ? 'line-through text-slate-400' : 'text-slate-800'}>
                    {m.title}
                  </span>
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      )}

      {/* Career Growth Reports */}
      <section className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">Career Growth Reports</h2>
            <p className="text-xs text-slate-500">
              Preview and export a structured summary of your actual Careerly progress.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              aria-label="Report period"
              value={reportPeriod}
              onChange={(e) => setReportPeriod(e.target.value as any)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
            >
              <option value="7d">Weekly (7d)</option>
              <option value="30d">Monthly (30d)</option>
              <option value="90d">Quarterly (90d)</option>
              <option value="all">All Time</option>
            </select>
            <button
              type="button"
              onClick={handleGenerateReport}
              className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
            >
              Preview Report
            </button>
            {reportPreview && (
              <button
                type="button"
                onClick={handleDownloadReport}
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                <Download className="h-3.5 w-3.5" />
                Export (.md)
              </button>
            )}
          </div>
        </div>

        {reportPreview && (
          <pre className="bg-slate-50 border border-slate-200 rounded-lg p-4 text-xs text-slate-800 whitespace-pre-wrap overflow-x-auto">
            {reportPreview.markdown}
          </pre>
        )}
      </section>

      {/* Analytics Privacy Control */}
      <section className="bg-white rounded-xl border border-slate-200 p-5 flex items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Shield className="h-5 w-5 text-indigo-600 shrink-0 mt-0.5" />
          <div>
            <h2 className="text-sm font-bold text-slate-900">Analytics &amp; Privacy Control</h2>
            <p className="text-xs text-slate-500">
              Your career records remain private and are never shared with employers without explicit permission.
            </p>
          </div>
        </div>
        <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer shrink-0">
          <input
            type="checkbox"
            checked={includeInTrends}
            onChange={(e) => handlePrivacyToggle(e.target.checked)}
            className="h-4 w-4 rounded text-indigo-600"
          />
          Enable trend insights
        </label>
      </section>

      <ConfirmModal
        open={Boolean(pendingDeleteGoal)}
        title="Delete Career Goal?"
        description={`Delete "${pendingDeleteGoal?.title || ''}" and its milestone progress?`}
        confirmLabel="Delete Goal"
        busy={deleting}
        onConfirm={confirmDeleteGoal}
        onCancel={() => setPendingDeleteGoal(null)}
      />
    </div>
  );
}
