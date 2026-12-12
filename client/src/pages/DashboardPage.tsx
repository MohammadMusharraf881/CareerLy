import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  FileUp,
  UserCheck,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileText,
  AlertCircle,
  Sparkles,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { api } from '../api/client';
import { CAREER_STAGE_LABELS, type DashboardData } from '../types';

function formatStatus(status: string): string {
  switch (status) {
    case 'review_required':
      return 'Extracted — Review Required';
    case 'profile_saved':
      return 'Processed & Saved';
    case 'extraction_successful':
      return 'Extraction Successful';
    case 'processing_failed':
      return 'Processing Failed';
    default:
      return 'Uploaded';
  }
}

export function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshingSnapshot, setRefreshingSnapshot] = useState(false);
  const [error, setError] = useState('');

  const loadDashboard = () => {
    api.dashboard
      .get()
      .then(setData)
      .catch((err) => setError(err.message || 'Failed to load dashboard.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  const handleRefreshSnapshot = async () => {
    setRefreshingSnapshot(true);
    try {
      await api.intelligence.refreshSnapshot();
      loadDashboard();
    } finally {
      setRefreshingSnapshot(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-8 bg-slate-200 rounded w-64" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="h-36 bg-slate-200 rounded-xl" />
          <div className="h-36 bg-slate-200 rounded-xl" />
          <div className="h-36 bg-slate-200 rounded-xl" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-rose-800 flex items-center gap-3">
        <AlertCircle className="h-5 w-5 shrink-0" />
        <span>{error || 'Unable to load dashboard data.'}</span>
      </div>
    );
  }

  const formattedDate = new Date(data.lastProfileUpdate).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  return (
    <div className="space-y-6">
      {/* Welcome Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Welcome back, {data.user.fullName}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {CAREER_STAGE_LABELS[data.completion.careerStage]} &middot; Careerly Foundation Workspace
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <Link
            to="/resume"
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 transition-colors"
          >
            <FileUp className="h-4 w-4" />
            <span>{data.activeResume ? 'Replace Resume' : 'Upload Resume'}</span>
          </Link>
          <Link
            to="/profile"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
          >
            <UserCheck className="h-4 w-4" />
            <span>View Career Profile</span>
          </Link>
        </div>
      </div>

      {/* Empty State Banner for New Users */}
      {data.isNewUser && (
        <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-6">
          <div className="flex items-start gap-4">
            <div className="h-10 w-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
              <Sparkles className="h-5 w-5" />
            </div>
            <div className="flex-1">
              <h2 className="text-base font-semibold text-slate-900">
                Get started with your Careerly Profile
              </h2>
              <p className="mt-1 text-sm text-slate-600 max-w-2xl">
                Upload your existing PDF or DOCX resume to extract your education, skills, projects, and
                experience automatically. You will review and confirm every detail before saving.
              </p>
              <div className="mt-4 flex flex-wrap gap-3">
                <Link
                  to="/resume"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
                >
                  <span>Upload Your Resume</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  to="/profile"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-white px-4 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-50"
                >
                  <span>Build Profile Manually</span>
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Key Metrics */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {/* Completion */}
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Profile Completion
            </span>
            <span className="text-sm font-bold text-indigo-600">{data.completion.percentage}%</span>
          </div>
          <div className="mt-3 h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
            <div
              className="h-full rounded-full bg-indigo-600 transition-all duration-300"
              style={{ width: `${data.completion.percentage}%` }}
            />
          </div>
          <p className="mt-3 text-xs text-slate-500">
            Measures profile completeness for your career stage, not job readiness.
          </p>
        </div>

        {/* Resume Status */}
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Resume Status
            </span>
            <FileText className="h-4 w-4 text-slate-400" />
          </div>
          {data.activeResume ? (
            <div className="mt-3">
              <p className="text-sm font-semibold text-slate-900 truncate">
                {data.activeResume.originalFilename}
              </p>
              <p className="mt-1 text-xs font-medium text-indigo-700">
                {formatStatus(data.activeResume.processingStatus)}
              </p>
            </div>
          ) : (
            <div className="mt-3">
              <p className="text-sm font-semibold text-slate-900">No resume uploaded</p>
              <p className="mt-1 text-xs text-slate-500">PDF or DOCX up to 5 MB</p>
            </div>
          )}
        </div>

        {/* Last Profile Update */}
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Last Profile Update
            </span>
            <Clock className="h-4 w-4 text-slate-400" />
          </div>
          <p className="mt-3 text-lg font-semibold text-slate-900">{formattedDate}</p>
          <p className="mt-1 text-xs text-slate-500">
            Your saved career profile persists independently of resume replacements.
          </p>
        </div>
      </div>

      {/* Next Step + Completion Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Next Step */}
        <div className="bg-white rounded-xl border border-slate-200 p-6 flex flex-col justify-between">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
              Recommended Next Step
            </span>
            <h2 className="mt-2 text-lg font-semibold text-slate-900">{data.nextStep.title}</h2>
            <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
              {data.nextStep.description}
            </p>
          </div>
          <div className="mt-5">
            <Link
              to={data.nextStep.actionPath}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 transition-colors"
            >
              <span>{data.nextStep.actionLabel}</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>

        {/* Missing / Completed Sections */}
        <div className="bg-white rounded-xl border border-slate-200 p-6">
          <h2 className="text-base font-semibold text-slate-900 mb-3">Profile Completeness Checklist</h2>
          <div className="space-y-2.5">
            {data.completion.sections
              .filter((s) => s.required || s.completed)
              .map((section) => (
                <div key={section.key} className="flex items-center justify-between text-sm">
                  <div className="flex items-center gap-2.5">
                    <CheckCircle2
                      className={`h-4 w-4 shrink-0 ${
                        section.completed ? 'text-emerald-600' : 'text-slate-300'
                      }`}
                    />
                    <span className={section.completed ? 'text-slate-700' : 'text-slate-500'}>
                      {section.label}
                    </span>
                  </div>
                  <span
                    className={`text-xs font-medium ${
                      section.completed ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {section.completed ? 'Complete' : 'Missing'}
                  </span>
                </div>
              ))}
          </div>
          {data.completion.recommendations.length > 0 && (
            <div className="mt-4 pt-3 border-t border-slate-100">
              <p className="text-xs font-medium text-slate-500 mb-1.5">Suggestions:</p>
              <ul className="list-disc list-inside space-y-1 text-xs text-slate-600">
                {data.completion.recommendations.map((rec) => (
                  <li key={rec}>{rec}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      {/* Unified Career Intelligence Summary */}
      {data.intelligenceSummary && (
        <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-indigo-600" />
                <h2 className="text-base font-bold text-slate-900">
                  Unified Career Intelligence Snapshot
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-50 text-indigo-700">
                  v{data.intelligenceSummary.version} · {data.intelligenceSummary.freshnessStatus}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Single source of truth combining your profile, resume claims, projects, assessments, mock interviews, and applications.
              </p>
            </div>
            <button
              type="button"
              onClick={handleRefreshSnapshot}
              disabled={refreshingSnapshot}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 self-start"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshingSnapshot ? 'animate-spin' : ''}`} />
              <span>{refreshingSnapshot ? 'Refreshing...' : 'Refresh Snapshot'}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="rounded-lg border border-slate-200 p-3">
              <p className="text-[11px] text-slate-500">Claimed Skills</p>
              <p className="text-lg font-bold text-slate-900 mt-0.5">
                {data.intelligenceSummary.evidenceSummary.claimedSkillsCount}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 p-3">
              <p className="text-[11px] text-slate-500">Project-Evidenced</p>
              <p className="text-lg font-bold text-emerald-700 mt-0.5">
                {data.intelligenceSummary.evidenceSummary.projectEvidencedSkillsCount}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 p-3">
              <p className="text-[11px] text-slate-500">Assessed Skills</p>
              <p className="text-lg font-bold text-indigo-700 mt-0.5">
                {data.intelligenceSummary.evidenceSummary.assessedSkillsCount}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 p-3">
              <p className="text-[11px] text-slate-500">Learning Activities</p>
              <p className="text-lg font-bold text-amber-700 mt-0.5">
                {data.intelligenceSummary.evidenceSummary.learningCompletedSkillsCount}
              </p>
              <p className="text-[10px] text-slate-400">Needs quiz/project proof</p>
            </div>
          </div>

          {data.intelligenceSummary.recommendedNextActions.length > 0 && (
            <div className="space-y-2.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Prioritized Intelligence Actions
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {data.intelligenceSummary.recommendedNextActions.slice(0, 4).map((act) => (
                  <div
                    key={act.key}
                    className="rounded-lg border border-slate-200 bg-slate-50/50 p-3.5 flex flex-col justify-between gap-2.5"
                  >
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-bold uppercase">
                          {act.priority}
                        </span>
                        <span className="text-[11px] text-slate-500">{act.supportingData}</span>
                      </div>
                      <p className="text-sm font-semibold text-slate-900 mt-1">{act.title}</p>
                      <p className="text-xs text-slate-600 mt-0.5">{act.reason}</p>
                      {act.supportingEvidence.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {act.supportingEvidence.slice(0, 2).map((ev) => (
                            <span
                              key={ev}
                              className="text-[10px] px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-600"
                            >
                              {ev}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    <Link
                      to={act.path}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline"
                    >
                      <span>{act.cta}</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                ))}
              </div>
            </div>
          )}

          {data.intelligenceSummary.outcomeSignals.outcomeAdjustedInsights.length > 0 && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-1">
              <p className="font-semibold text-slate-800">Application Outcome Signals</p>
              {data.intelligenceSummary.outcomeSignals.outcomeAdjustedInsights.map((insight) => (
                <p key={insight} className="text-slate-600">
                  &bull; {insight}
                </p>
              ))}
              <p className="text-[11px] text-slate-400 italic pt-0.5">
                {data.intelligenceSummary.outcomeSignals.guardrailNote}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
