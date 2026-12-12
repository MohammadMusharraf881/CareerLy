import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Briefcase,
  Plus,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  FileEdit,
  Map,
  MessageSquare,
} from 'lucide-react';
import { api, ApiError } from '../api/client';
import { useToast } from '../context/ToastContext';
import type { JobStatus, TargetJob } from '../types';
import { ConfirmModal } from '../components/ui/ConfirmModal';
import { ErrorStateCard } from '../components/ui/StateBanner';

const STATUS_OPTIONS: Array<{ value: JobStatus; label: string }> = [
  { value: 'saved', label: 'Saved' },
  { value: 'planning_to_apply', label: 'Planning to Apply' },
  { value: 'preparing', label: 'Preparing' },
  { value: 'applied', label: 'Applied' },
  { value: 'assessment', label: 'Assessment' },
  { value: 'interview', label: 'Interview' },
  { value: 'offer_received', label: 'Offer Received' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'withdrawn', label: 'Withdrawn' },
];

export function JobsPage() {
  const { showToast } = useToast();
  const [jobs, setJobs] = useState<TargetJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [pendingDeleteJob, setPendingDeleteJob] = useState<TargetJob | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [title, setTitle] = useState('');
  const [company, setCompany] = useState('');
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadJobs = () => {
    setLoading(true);
    setLoadError('');
    api.jobs
      .list()
      .then((res) => setJobs(res.jobs))
      .catch((err) => {
        const msg = err instanceof ApiError ? err.message : 'Failed to load target jobs.';
        setLoadError(msg);
        showToast(msg, 'error');
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadJobs();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || description.trim().length < 20) {
      showToast('Please enter a job title and paste the job description (20+ chars).', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.jobs.create({ title, company, location, description });
      setJobs((prev) => [res.job, ...prev]);
      setTitle('');
      setCompany('');
      setLocation('');
      setDescription('');
      setShowForm(false);
      showToast('Job analyzed! Review your fit score and skill gaps below.', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to analyze job.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusChange = async (jobId: string, status: JobStatus) => {
    try {
      const res = await api.jobs.updateStatus(jobId, status);
      setJobs((prev) => prev.map((j) => (j.id === jobId ? res.job : j)));
      showToast('Application status updated.', 'success');
    } catch {
      showToast('Failed to update status.', 'error');
    }
  };

  const confirmDelete = async () => {
    if (!pendingDeleteJob) return;
    setDeleting(true);
    try {
      await api.jobs.remove(pendingDeleteJob.id);
      setJobs((prev) => prev.filter((j) => j.id !== pendingDeleteJob.id));
      showToast('Target job removed.', 'info');
      setPendingDeleteJob(null);
    } catch {
      showToast('Failed to delete target job.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Target Jobs &amp; Skill-Gap Analysis
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Save target job descriptions to extract requirements, calculate your profile fit, and drive Phase 2 preparation.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((s) => !s)}
          className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" />
          <span>{showForm ? 'Close Form' : 'Add Target Job'}</span>
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={handleCreate}
          className="bg-white rounded-xl border border-slate-200 p-6 space-y-4"
        >
          <h2 className="text-base font-semibold text-slate-900">Submit Job Description</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Job Title *</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Data Analyst"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Company</label>
              <input
                type="text"
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                placeholder="e.g., Razorpay"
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
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Job Description *
            </label>
            <textarea
              rows={6}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Paste the full job description (required skills, responsibilities, preferred skills)..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              <Sparkles className="h-4 w-4" />
              <span>{submitting ? 'Analyzing...' : 'Analyze & Save Job'}</span>
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="h-40 bg-slate-200 rounded-xl animate-pulse" />
      ) : loadError ? (
        <ErrorStateCard message={loadError} onRetry={loadJobs} />
      ) : jobs.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center">
          <Briefcase className="h-10 w-10 text-slate-300 mx-auto mb-3" />
          <h2 className="text-base font-semibold text-slate-900">No target jobs saved yet</h2>
          <p className="mt-1 text-sm text-slate-500 max-w-md mx-auto">
            Add a job description to see your skill match, identify missing skills, tailor your resume, and generate a personalized learning roadmap.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {jobs.map((job) => (
            <div key={job.id} className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-3 flex-wrap">
                    <h2 className="text-lg font-bold text-slate-900">{job.title}</h2>
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                        job.fitAnalysis.fitScore >= 70
                          ? 'bg-emerald-50 text-emerald-700'
                          : job.fitAnalysis.fitScore >= 45
                            ? 'bg-indigo-50 text-indigo-700'
                            : 'bg-amber-50 text-amber-800'
                      }`}
                    >
                      {job.fitAnalysis.fitScore}%
                      {job.fitAnalysis.classification
                        ? ` · ${job.fitAnalysis.classification.replace(/_/g, ' ')}`
                        : ' Profile Match'}
                    </span>
                  </div>
                  <p className="text-sm text-slate-600 mt-0.5">
                    {[job.company, job.location, job.extractedRequirements.experienceLevel]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <select
                    aria-label="Job status"
                    value={job.status}
                    onChange={(e) => handleStatusChange(job.id, e.target.value as JobStatus)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
                  >
                    {STATUS_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => setPendingDeleteJob(job)}
                    aria-label={`Delete ${job.title}`}
                    className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {job.fitAnalysis.strengths.length > 0 && (
                <p className="text-xs text-slate-600 bg-slate-50 rounded-lg px-3 py-2">
                  <strong>Why it fits:</strong> {job.fitAnalysis.strengths[0]}
                </p>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-slate-100">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700 mb-1.5 flex items-center gap-1">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Matched Skills ({job.fitAnalysis.matchedSkills.length})
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {job.fitAnalysis.matchedSkills.length === 0 ? (
                      <span className="text-xs text-slate-500">None matched yet</span>
                    ) : (
                      job.fitAnalysis.matchedSkills.map((s) => (
                        <span
                          key={s}
                          className="rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-xs font-medium text-emerald-800"
                        >
                          {s}
                        </span>
                      ))
                    )}
                  </div>
                </div>

                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-indigo-700 mb-1.5">
                    Related / Partial ({job.fitAnalysis.partialMatches?.length ?? 0})
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {!job.fitAnalysis.partialMatches || job.fitAnalysis.partialMatches.length === 0 ? (
                      <span className="text-xs text-slate-500">None</span>
                    ) : (
                      job.fitAnalysis.partialMatches.map((s) => (
                        <span
                          key={s}
                          className="rounded-md bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-xs font-medium text-indigo-800"
                        >
                          {s}
                        </span>
                      ))
                    )}
                  </div>
                </div>

                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-amber-700 mb-1.5 flex items-center gap-1">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Missing Critical Skills ({job.fitAnalysis.missingCriticalSkills.length})
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {job.fitAnalysis.missingCriticalSkills.length === 0 ? (
                      <span className="text-xs text-emerald-700">No critical gaps detected</span>
                    ) : (
                      job.fitAnalysis.missingCriticalSkills.map((s) => (
                        <span
                          key={s}
                          className="rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 text-xs font-medium text-amber-800"
                        >
                          {s}
                        </span>
                      ))
                    )}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
                <Link
                  to="/resume-improvement"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-800"
                >
                  <FileEdit className="h-3.5 w-3.5" />
                  Tailor Resume
                </Link>
                <Link
                  to="/roadmaps"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-800"
                >
                  <Map className="h-3.5 w-3.5" />
                  Build Learning Roadmap
                </Link>
                <Link
                  to="/interview-prep"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-800"
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  Practice Interview Questions
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmModal
        open={Boolean(pendingDeleteJob)}
        title="Remove Target Job?"
        description={`Remove "${pendingDeleteJob?.title || ''}" from your saved jobs & tracker? Any linked learning roadmaps will remain intact.`}
        confirmLabel="Remove Job"
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setPendingDeleteJob(null)}
      />
    </div>
  );
}
