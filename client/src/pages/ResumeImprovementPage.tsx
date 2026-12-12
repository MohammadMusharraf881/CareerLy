import { useEffect, useState } from 'react';
import {
  FileEdit,
  Plus,
  Check,
  X,
  Download,
  History,
  Trash2,
  AlertTriangle,
  Edit3,
} from 'lucide-react';
import { api, ApiError } from '../api/client';
import { useToast } from '../context/ToastContext';
import type { ResumeVersion, TargetJob } from '../types';
import { ConfirmModal } from '../components/ui/ConfirmModal';
import { ErrorStateCard } from '../components/ui/StateBanner';

export function ResumeImprovementPage() {
  const { showToast } = useToast();
  const [versions, setVersions] = useState<ResumeVersion[]>([]);
  const [jobs, setJobs] = useState<TargetJob[]>([]);
  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [pendingDeleteVersion, setPendingDeleteVersion] = useState<ResumeVersion | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [targetJobId, setTargetJobId] = useState<string>('');
  const [versionName, setVersionName] = useState('');
  const [creating, setCreating] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [showCompare, setShowCompare] = useState(false);

  const loadStudio = () => {
    setLoading(true);
    setLoadError('');
    Promise.all([api.resumeImprovement.list(), api.jobs.list()])
      .then(([vRes, jRes]) => {
        setVersions(vRes.versions);
        setJobs(jRes.jobs);
        if (vRes.versions.length > 0) {
          setSelectedVersionId(vRes.versions[0].id);
        }
      })
      .catch((err) => {
        const msg = err instanceof ApiError ? err.message : 'Failed to load resume studio.';
        setLoadError(msg);
        showToast(msg, 'error');
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadStudio();
  }, []);

  const activeVersion = versions.find((v) => v.id === selectedVersionId) ?? null;

  const handleCreateVersion = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const res = await api.resumeImprovement.create({
        targetJobId: targetJobId || null,
        versionName: versionName.trim() || undefined,
      });
      setVersions((prev) => [res.version, ...prev]);
      setSelectedVersionId(res.version.id);
      setVersionName('');
      showToast('Resume analysis complete! Review suggestions below.', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to create resume version.', 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleSuggestion = async (
    suggestionId: string,
    status: 'accepted' | 'rejected' | 'edited',
    editedText?: string
  ) => {
    if (!activeVersion) return;
    try {
      const res = await api.resumeImprovement.actOnSuggestion(
        activeVersion.id,
        suggestionId,
        status,
        editedText
      );
      setVersions((prev) => prev.map((v) => (v.id === res.version.id ? res.version : v)));
      setEditingId(null);
      showToast(`Suggestion ${status}.`, 'success');
    } catch {
      showToast('Failed to update suggestion.', 'error');
    }
  };

  const handleExport = async () => {
    if (!activeVersion) return;
    try {
      const res = await api.resumeImprovement.exportMarkdown(activeVersion.id);
      const blob = new Blob([res.markdown], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = res.filename;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Exported updated resume version!', 'success');
    } catch {
      showToast('Failed to export resume.', 'error');
    }
  };

  const confirmDeleteVersion = async () => {
    if (!pendingDeleteVersion) return;
    setDeleting(true);
    try {
      await api.resumeImprovement.remove(pendingDeleteVersion.id);
      const next = versions.filter((v) => v.id !== pendingDeleteVersion.id);
      setVersions(next);
      if (selectedVersionId === pendingDeleteVersion.id) {
        setSelectedVersionId(next[0]?.id ?? null);
      }
      showToast('Version deleted.', 'info');
      setPendingDeleteVersion(null);
    } catch {
      showToast('Failed to delete version.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Resume Improvement Studio
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Tailor your confirmed career profile to specific jobs. Careerly never invents skills or guarantees ATS selection.
        </p>
      </div>

      {/* Create New Tailored Version */}
      <form
        onSubmit={handleCreateVersion}
        className="bg-white rounded-xl border border-slate-200 p-5 flex flex-col md:flex-row gap-3 items-end"
      >
        <div className="flex-1 w-full">
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Target Job (optional)
          </label>
          <select
            value={targetJobId}
            onChange={(e) => setTargetJobId(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="">General Resume Improvement</option>
            {jobs.map((j) => (
              <option key={j.id} value={j.id}>
                {j.title} {j.company ? `— ${j.company}` : ''} ({j.fitAnalysis.fitScore}% match)
              </option>
            ))}
          </select>
        </div>
        <div className="flex-1 w-full">
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Version Name (optional)
          </label>
          <input
            type="text"
            value={versionName}
            onChange={(e) => setVersionName(e.target.value)}
            placeholder="e.g., Data Analyst v2"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <button
          type="submit"
          disabled={creating}
          className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60 shrink-0"
        >
          <Plus className="h-4 w-4" />
          <span>{creating ? 'Analyzing...' : 'Analyze & Create Version'}</span>
        </button>
      </form>

      {loading ? (
        <div className="h-40 bg-slate-200 rounded-xl animate-pulse" />
      ) : loadError ? (
        <ErrorStateCard message={loadError} onRetry={loadStudio} />
      ) : versions.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center">
          <FileEdit className="h-10 w-10 text-slate-300 mx-auto mb-3" />
          <h2 className="text-base font-semibold text-slate-900">No resume versions yet</h2>
          <p className="mt-1 text-sm text-slate-500">
            Click &ldquo;Analyze &amp; Create Version&rdquo; above to inspect weak bullets, summary opportunities, and job keyword alignment.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-5">
          {/* Version Sidebar */}
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 px-1">
              Saved Versions ({versions.length})
            </p>
            {versions.map((v) => (
              <div
                key={v.id}
                className={`rounded-xl border p-3.5 transition-colors flex items-start justify-between gap-2 ${
                  v.id === activeVersion?.id
                    ? 'border-indigo-500 bg-indigo-50/60'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setSelectedVersionId(v.id)}
                  className="text-left flex-1 min-w-0"
                >
                  <p className="text-sm font-semibold text-slate-900 leading-snug truncate">
                    {v.versionName}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    {v.suggestions.filter((s) => s.status === 'pending').length} pending suggestions
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setPendingDeleteVersion(v)}
                  aria-label={`Delete version ${v.versionName}`}
                  className="text-slate-400 hover:text-rose-600 p-1 shrink-0"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>

          {/* Active Version Workspace */}
          {activeVersion && (
            <div className="lg:col-span-3 space-y-5">
              <div className="bg-white rounded-xl border border-slate-200 p-5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">{activeVersion.versionName}</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Sections needing work:{' '}
                    {activeVersion.sectionsNeedingWork.length > 0
                      ? activeVersion.sectionsNeedingWork.join(', ')
                      : 'None flagged'}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setShowCompare((s) => !s)}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    {showCompare ? 'Hide Comparison' : 'Compare Original vs Updated'}
                  </button>
                  <button
                    type="button"
                    onClick={handleExport}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Export Resume (.md)
                  </button>
                </div>
              </div>

              {showCompare && (
                <div className="bg-white rounded-xl border border-slate-200 p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                      Original Summary
                    </p>
                    <p className="text-sm text-slate-600 bg-slate-50 rounded-lg p-3">
                      {activeVersion.baseProfile.professionalSummary.summary || '(Empty)'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700 mb-2">
                      Updated Summary
                    </p>
                    <p className="text-sm text-slate-900 bg-emerald-50/60 border border-emerald-200 rounded-lg p-3">
                      {activeVersion.updatedProfile.professionalSummary.summary || '(Empty)'}
                    </p>
                  </div>
                </div>
              )}

              {/* Suggestions List */}
              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-slate-800">
                  Improvement Suggestions ({activeVersion.suggestions.length})
                </h3>
                {activeVersion.suggestions.map((sg) => (
                  <div key={sg.id} className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-indigo-600">
                          {sg.section}
                        </span>
                        <h4 className="text-sm font-semibold text-slate-900">{sg.title}</h4>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold capitalize ${
                          sg.status === 'accepted' || sg.status === 'edited'
                            ? 'bg-emerald-50 text-emerald-700'
                            : sg.status === 'rejected'
                              ? 'bg-slate-100 text-slate-500'
                              : 'bg-amber-50 text-amber-800'
                        }`}
                      >
                        {sg.status}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                      <div className="rounded-lg bg-slate-50 p-3 border border-slate-200">
                        <p className="font-semibold text-slate-500 mb-1">Original</p>
                        <p className="text-slate-700">{sg.originalText}</p>
                      </div>
                      <div className="rounded-lg bg-indigo-50/50 p-3 border border-indigo-200">
                        <p className="font-semibold text-indigo-700 mb-1">Suggested</p>
                        <p className="text-slate-900">{sg.editedText || sg.suggestedText}</p>
                      </div>
                    </div>

                    <p className="text-xs text-slate-600">{sg.reason}</p>

                    {sg.clarificationPrompt && (
                      <div className="flex items-start gap-2 rounded-lg bg-amber-50 border border-amber-200 p-2.5 text-xs text-amber-900">
                        <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                        <span>{sg.clarificationPrompt}</span>
                      </div>
                    )}

                    {editingId === sg.id ? (
                      <div className="space-y-2 pt-1">
                        <textarea
                          rows={3}
                          value={editDraft}
                          onChange={(e) => setEditDraft(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        />
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => handleSuggestion(sg.id, 'edited', editDraft)}
                            className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                          >
                            Save Edited Version
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      sg.section !== 'keywords' && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => handleSuggestion(sg.id, 'accepted')}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                          >
                            <Check className="h-3.5 w-3.5" />
                            Accept
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(sg.id);
                              setEditDraft(sg.editedText || sg.suggestedText);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSuggestion(sg.id, 'rejected')}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                          >
                            <X className="h-3.5 w-3.5" />
                            Reject
                          </button>
                        </div>
                      )
                    )}
                  </div>
                ))}
              </div>

              {/* Change History */}
              <div className="bg-white rounded-xl border border-slate-200 p-5">
                <div className="flex items-center gap-2 mb-3">
                  <History className="h-4 w-4 text-slate-500" />
                  <h3 className="text-sm font-semibold text-slate-900">Change History</h3>
                </div>
                <ul className="space-y-2 text-xs text-slate-600">
                  {activeVersion.changeHistory.map((h) => (
                    <li key={h.id} className="flex items-center justify-between gap-2 border-b border-slate-100 pb-1.5">
                      <span>{h.detail}</span>
                      <span className="text-slate-400 shrink-0">
                        {new Date(h.timestamp).toLocaleString('en-IN')}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </div>
      )}

      <ConfirmModal
        open={Boolean(pendingDeleteVersion)}
        title="Delete Resume Version?"
        description={`Permanently delete "${pendingDeleteVersion?.versionName || ''}" and its suggestion history? Your main Career Profile remains untouched.`}
        confirmLabel="Delete Version"
        busy={deleting}
        onConfirm={confirmDeleteVersion}
        onCancel={() => setPendingDeleteVersion(null)}
      />
    </div>
  );
}
