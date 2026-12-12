import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BellRing, Plus, Trash2, Pause, Play } from 'lucide-react';
import { api, ApiError } from '../api/client';
import { useToast } from '../context/ToastContext';
import type { JobAlert, JobAlertNotification } from '../types';
import { ConfirmModal } from '../components/ui/ConfirmModal';
import { ErrorStateCard } from '../components/ui/StateBanner';

export function JobAlertsPage() {
  const { showToast } = useToast();
  const [alerts, setAlerts] = useState<JobAlert[]>([]);
  const [notifications, setNotifications] = useState<JobAlertNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [pendingDeleteAlert, setPendingDeleteAlert] = useState<JobAlert | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [name, setName] = useState('');
  const [query, setQuery] = useState('');
  const [location, setLocation] = useState('');
  const [skillsText, setSkillsText] = useState('');
  const [frequency, setFrequency] = useState<'instant' | 'daily' | 'weekly'>('daily');
  const [creating, setCreating] = useState(false);

  const loadAlerts = () => {
    setLoading(true);
    setLoadError('');
    api.discovery
      .alerts()
      .then((res) => {
        setAlerts(res.alerts);
        setNotifications(res.notifications);
      })
      .catch((err) => {
        const msg = err instanceof ApiError ? err.message : 'Failed to load job alerts.';
        setLoadError(msg);
        showToast(msg, 'error');
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadAlerts();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      await api.discovery.createAlert({
        name,
        criteria: {
          query: query.trim() || undefined,
          locations: location.trim() ? [location.trim()] : undefined,
          skills: skillsText.split(',').map((s) => s.trim()).filter(Boolean),
        },
        frequency,
        inAppEnabled: true,
      });
      setName('');
      setQuery('');
      setLocation('');
      setSkillsText('');
      showToast('Smart job alert created!', 'success');
      loadAlerts();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to create alert.', 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleToggle = async (alert: JobAlert) => {
    try {
      const res = await api.discovery.toggleAlert(alert.id, !alert.isActive);
      setAlerts((prev) => prev.map((a) => (a.id === alert.id ? res.alert : a)));
    } catch {
      showToast('Failed to update alert.', 'error');
    }
  };

  const confirmDelete = async () => {
    if (!pendingDeleteAlert) return;
    setDeleting(true);
    try {
      await api.discovery.deleteAlert(pendingDeleteAlert.id);
      setAlerts((prev) => prev.filter((a) => a.id !== pendingDeleteAlert.id));
      showToast('Alert deleted.', 'info');
      setPendingDeleteAlert(null);
    } catch {
      showToast('Failed to delete alert.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
          <BellRing className="h-6 w-6 text-indigo-600" />
          Smart Job Alerts
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Save search criteria to get notified of newly matching jobs without duplicate alerts.
        </p>
      </div>

      <form
        onSubmit={handleCreate}
        className="bg-white rounded-xl border border-slate-200 p-5 grid grid-cols-1 sm:grid-cols-5 gap-3 items-end"
      >
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Alert Name *</label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g., Remote Python Roles"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Role / Keyword</label>
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="e.g., Data Analyst"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Location</label>
          <input
            type="text"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="e.g., Bengaluru / Remote"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Frequency</label>
          <select
            value={frequency}
            onChange={(e) => setFrequency(e.target.value as 'instant' | 'daily' | 'weekly')}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="instant">Instant</option>
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
          </select>
        </div>
        <button
          type="submit"
          disabled={creating}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" />
          Create Alert
        </button>
      </form>

      {loading ? (
        <div className="h-32 bg-slate-200 rounded-xl animate-pulse" />
      ) : loadError ? (
        <ErrorStateCard message={loadError} onRetry={loadAlerts} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">Your Alerts ({alerts.length})</h2>
            {alerts.length === 0 ? (
              <p className="text-xs text-slate-500">No alerts configured yet.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {alerts.map((a) => (
                  <div key={a.id} className="py-3 flex items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{a.name}</p>
                      <p className="text-xs text-slate-500 capitalize">
                        {a.frequency} · {a.isActive ? 'Active' : 'Paused'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleToggle(a)}
                        aria-label={a.isActive ? 'Pause alert' : 'Resume alert'}
                        className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                      >
                        {a.isActive ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingDeleteAlert(a)}
                        aria-label={`Delete alert ${a.name}`}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">
              Matched Alert Notifications ({notifications.length})
            </h2>
            {notifications.length === 0 ? (
              <p className="text-xs text-slate-500">No matching notifications yet.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {notifications.map((n) => (
                  <Link
                    key={n.id}
                    to={`/discover/${n.jobId}`}
                    className="block py-2.5 hover:bg-slate-50 rounded px-2 text-xs"
                  >
                    <p className="font-semibold text-slate-900">{n.message}</p>
                    <p className="text-slate-400 mt-0.5">
                      {new Date(n.createdAt).toLocaleString('en-IN')}
                    </p>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(pendingDeleteAlert)}
        title="Delete Job Alert?"
        description={`Delete "${pendingDeleteAlert?.name || ''}"? You will stop receiving new matching job alerts for this rule.`}
        confirmLabel="Delete Alert"
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setPendingDeleteAlert(null)}
      />
    </div>
  );
}
