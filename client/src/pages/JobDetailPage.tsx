import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  ArrowLeft,
  ExternalLink,
  Bookmark,
  CheckCircle2,
  AlertTriangle,
  ShieldAlert,
  FileEdit,
  Map,
  MessageSquare,
} from 'lucide-react';
import { api, ApiError } from '../api/client';
import { useToast } from '../context/ToastContext';
import type { DiscoveredJob, JobStatus } from '../types';

const GUIDANCE_BADGE: Record<string, { label: string; color: string }> = {
  apply_now: { label: 'Apply Now', color: 'bg-emerald-100 text-emerald-800' },
  improve_resume_first: { label: 'Improve Resume First', color: 'bg-indigo-100 text-indigo-800' },
  prepare_first: { label: 'Prepare First', color: 'bg-amber-100 text-amber-800' },
  consider_another: { label: 'Consider Another Opportunity', color: 'bg-rose-100 text-rose-800' },
};

export function JobDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { showToast } = useToast();
  const [job, setJob] = useState<DiscoveredJob | null>(null);
  const [loading, setLoading] = useState(true);
  const [notes, setNotes] = useState('');
  const [followUpDate, setFollowUpDate] = useState('');
  const [status, setStatus] = useState<JobStatus>('saved');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!id) return;
    api.discovery
      .getJob(id)
      .then((res) => setJob(res.job))
      .catch((err) => showToast(err.message || 'Failed to load job details.', 'error'))
      .finally(() => setLoading(false));
  }, [id]);

  const handleSaveOrApply = async (targetStatus: JobStatus) => {
    if (!job) return;
    setSaving(true);
    try {
      await api.discovery.saveJob(job.id, { status: targetStatus, notes, followUpDate });
      setStatus(targetStatus);
      setJob({ ...job, isSaved: true });
      showToast(
        targetStatus === 'applied'
          ? 'Recorded as Applied in your Application Tracker!'
          : 'Saved to your Application Tracker.',
        'success'
      );
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to update tracker.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleReport = async () => {
    if (!job) return;
    try {
      const res = await api.discovery.reportJob(job.id, 'User flagged for verification review');
      setJob(res.job);
      showToast('Listing flagged for review.', 'info');
    } catch {
      showToast('Failed to report listing.', 'error');
    }
  };

  if (loading) {
    return <div className="h-48 bg-slate-200 rounded-xl animate-pulse" />;
  }
  if (!job) {
    return <p className="text-sm text-rose-600">Job listing not found.</p>;
  }

  const guidance = job.match ? GUIDANCE_BADGE[job.match.readinessGuidance] : null;

  return (
    <div className="space-y-6">
      <Link
        to="/discover"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Discover Jobs
      </Link>

      {/* Safety / Suspicious Warning */}
      {(job.suspiciousFlags.length > 0 || job.isFlagged) && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 flex items-start gap-3 text-sm text-rose-900">
          <ShieldAlert className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Trust &amp; Safety Notice</p>
            <p className="text-xs mt-0.5">
              Never pay registration fees or share Aadhaar/PAN/bank OTPs during job applications.
            </p>
            {job.suspiciousFlags.length > 0 && (
              <ul className="list-disc list-inside text-xs mt-1">
                {job.suspiciousFlags.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Original Employer-Provided Details */}
        <div className="lg:col-span-2 space-y-5">
          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Original Employer Listing · {job.sourceName}
                </span>
                <h1 className="text-2xl font-bold text-slate-900 mt-1">{job.title}</h1>
                <p className="text-sm text-slate-600 mt-0.5">
                  {job.company} · {job.location || 'Remote'} ·{' '}
                  <span className="capitalize">{job.workArrangement}</span> ·{' '}
                  <span className="capitalize">{job.employmentType.replace('_', ' ')}</span>
                </p>
              </div>
              <a
                href={job.applyUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
              >
                <span>Open Original Application</span>
                <ExternalLink className="h-4 w-4" />
              </a>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-slate-100 text-xs">
              <div>
                <p className="text-slate-400">Experience</p>
                <p className="font-semibold text-slate-800">{job.experienceLevel} yrs</p>
              </div>
              <div>
                <p className="text-slate-400">Salary</p>
                <p className="font-semibold text-slate-800">{job.salaryDisplay || 'Not disclosed'}</p>
              </div>
              <div>
                <p className="text-slate-400">Freshness</p>
                <p className="font-semibold text-slate-800 capitalize">{job.freshnessStatus}</p>
              </div>
              <div>
                <p className="text-slate-400">Last Checked</p>
                <p className="font-semibold text-slate-800">
                  {new Date(job.lastCheckedAt).toLocaleDateString('en-IN')}
                </p>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100">
              <h2 className="text-sm font-semibold text-slate-900 mb-2">Job Description</h2>
              <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                {job.description}
              </p>
            </div>

            <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
              <span>
                Source URL:{' '}
                <a href={job.sourceUrl} target="_blank" rel="noreferrer" className="underline">
                  {job.sourceName}
                </a>
              </span>
              <button
                type="button"
                onClick={handleReport}
                className="text-rose-600 hover:underline font-medium"
              >
                Report Suspicious Listing
              </button>
            </div>
          </div>
        </div>

        {/* Right: Careerly AI Analysis & Application Tracker */}
        <div className="space-y-5">
          {job.match && (
            <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-indigo-600">
                  Careerly Match &amp; Readiness
                </span>
                <span className="text-lg font-bold text-slate-900">{job.match.score}%</span>
              </div>

              {guidance && (
                <div className={`rounded-lg px-3 py-2 text-xs font-semibold ${guidance.color}`}>
                  Guidance: {guidance.label}
                </div>
              )}
              <p className="text-xs text-slate-600">{job.match.readinessSummary}</p>

              <div className="space-y-2 text-xs">
                <p className="font-semibold text-emerald-700 flex items-center gap-1">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Matched Skills ({job.match.matchedSkills.length})
                </p>
                <div className="flex flex-wrap gap-1">
                  {job.match.matchedSkills.map((s) => (
                    <span key={s} className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800">
                      {s}
                    </span>
                  ))}
                </div>
              </div>

              {job.match.missingCriticalSkills.length > 0 && (
                <div className="space-y-2 text-xs">
                  <p className="font-semibold text-amber-700 flex items-center gap-1">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Missing Requirements ({job.match.missingCriticalSkills.length})
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {job.match.missingCriticalSkills.map((s) => (
                      <span key={s} className="px-2 py-0.5 rounded bg-amber-50 text-amber-800">
                        {s}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="pt-3 border-t border-slate-100 space-y-2">
                <Link
                  to="/resume-improvement"
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <FileEdit className="h-3.5 w-3.5" />
                  Tailor Resume for This Job
                </Link>
                <Link
                  to="/roadmaps"
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Map className="h-3.5 w-3.5" />
                  Build Learning Roadmap
                </Link>
                <Link
                  to="/interview-prep"
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  Practice Interview Questions
                </Link>
              </div>
            </div>
          )}

          {/* Save & Application Workflow */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">Application Tracker</h2>
            <select
              aria-label="Application status"
              value={status}
              onChange={(e) => setStatus(e.target.value as JobStatus)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            >
              <option value="saved">Saved</option>
              <option value="planning_to_apply">Planning to Apply</option>
              <option value="applied">Applied</option>
              <option value="assessment">Assessment</option>
              <option value="interview">Interview</option>
              <option value="offer_received">Offer Received</option>
              <option value="rejected">Rejected</option>
              <option value="withdrawn">Withdrawn</option>
            </select>
            <input
              type="date"
              value={followUpDate}
              onChange={(e) => setFollowUpDate(e.target.value)}
              aria-label="Follow-up reminder date"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Personal notes (referral, deadline, prep focus)..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSaveOrApply(status)}
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Bookmark className="h-3.5 w-3.5" />
                Save
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSaveOrApply('applied')}
                className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Mark Applied
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
