import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  FileUp,
  UserCheck,
  ArrowRight,
  CheckCircle2,
  FileText,
  Sparkles,
  RefreshCw,
  ShieldCheck,
  Target,
  Map,
  Search,
  AlertTriangle,
} from 'lucide-react';
import { api, ApiError } from '../api/client';
import { useToast } from '../context/ToastContext';
import { CAREER_STAGE_LABELS, type DashboardData } from '../types';
import { PageHeader } from '../components/ui/PageHeader';
import { ErrorStateCard, LoadingSkeleton } from '../components/ui/StateBanner';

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
  const { showToast } = useToast();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshingSnapshot, setRefreshingSnapshot] = useState(false);
  const [error, setError] = useState('');

  const loadDashboard = () => {
    setLoading(true);
    setError('');
    api.dashboard
      .get()
      .then(setData)
      .catch((err) =>
        setError(err instanceof ApiError ? err.message : 'Failed to load dashboard.')
      )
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
      showToast('Career intelligence snapshot refreshed.', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to refresh snapshot.', 'error');
    } finally {
      setRefreshingSnapshot(false);
    }
  };

  if (loading) {
    return <LoadingSkeleton rows={4} />;
  }

  if (error || !data) {
    return (
      <ErrorStateCard
        message={error || 'Unable to load dashboard data.'}
        onRetry={loadDashboard}
      />
    );
  }

  const intel = data.intelligenceSummary;
  const topReadiness = intel?.roleReadiness?.[0] ?? null;
  const targetJobsCount = intel?.targetJobsSummary?.totalTargetJobs ?? 0;
  const roadmapsCount = intel?.learningSignals?.roadmapsCount ?? 0;
  const assessmentsCount = intel?.assessmentSignals?.totalAttempts ?? 0;
  const submittedApps = intel?.outcomeSignals?.submittedCount ?? 0;
  const recurringMissing = intel?.targetJobsSummary?.recurringMissingSkills ?? [];
  const weakTopics = intel?.assessmentSignals?.weakTopics ?? [];

  const setupMilestones = [
    {
      key: 'profile',
      label: 'Complete your career profile (80%+)',
      done: data.completion.percentage >= 80,
      to: '/profile',
      cta: 'Update Profile',
    },
    {
      key: 'resume',
      label:
        data.activeResume?.processingStatus === 'review_required'
          ? 'Review extracted resume fields'
          : 'Upload & confirm your resume',
      done: Boolean(data.activeResume) && data.activeResume?.processingStatus === 'profile_saved',
      to: '/resume',
      cta: data.activeResume ? 'Review Resume' : 'Upload Resume',
    },
    {
      key: 'target',
      label: 'Add a target job description or role goal',
      done: targetJobsCount > 0 || (intel?.targetJobsSummary?.preferredRoles?.length ?? 0) > 0,
      to: '/jobs',
      cta: 'Add Target Job',
    },
    {
      key: 'assessment',
      label: 'Take a baseline skill assessment',
      done: assessmentsCount > 0,
      to: '/assessments',
      cta: 'Practice Assessment',
    },
    {
      key: 'application',
      label: 'Save & track your first application',
      done: submittedApps > 0 || targetJobsCount > 0,
      to: '/discover',
      cta: 'Discover Jobs',
    },
  ];
  const pendingMilestones = setupMilestones.filter((m) => !m.done);

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome back, ${data.user.fullName}`}
        description={`${CAREER_STAGE_LABELS[data.completion.careerStage]} · Unified Career Intelligence Workspace`}
        badge={
          intel
            ? `Snapshot v${intel.version} · ${intel.freshnessStatus}`
            : undefined
        }
        actions={
          <>
            <Link
              to="/discover"
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 transition-colors"
            >
              <Search className="h-4 w-4" />
              <span>Discover Jobs</span>
            </Link>
            <Link
              to="/resume"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
            >
              <FileUp className="h-4 w-4" />
              <span>{data.activeResume ? 'Replace Resume' : 'Upload Resume'}</span>
            </Link>
            <Link
              to="/profile"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
            >
              <UserCheck className="h-4 w-4" />
              <span>Career Profile</span>
            </Link>
          </>
        }
      />

      {/* Contextual Onboarding & Setup Guidance (disappears automatically once complete) */}
      {(data.isNewUser || pendingMilestones.length > 0) && (
        <section
          aria-label="Onboarding checklist"
          className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-5 sm:p-6 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-start gap-3">
              <div className="h-9 w-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
                <Sparkles className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  {data.isNewUser
                    ? 'Get started with Careerly'
                    : `Career Setup Progress (${setupMilestones.length - pendingMilestones.length}/${setupMilestones.length} complete)`}
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Complete these foundational steps so Careerly can tailor job matches, learning roadmaps, and mock interviews to your verified profile.
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            {setupMilestones.map((step) => (
              <div
                key={step.key}
                className={`rounded-xl border p-3 flex flex-col justify-between gap-2 text-xs ${
                  step.done
                    ? 'bg-white/70 border-emerald-200 text-slate-600'
                    : 'bg-white border-indigo-200 text-slate-900 shadow-xs'
                }`}
              >
                <div className="flex items-start gap-2">
                  <CheckCircle2
                    className={`h-4 w-4 shrink-0 mt-0.5 ${
                      step.done ? 'text-emerald-600' : 'text-slate-300'
                    }`}
                  />
                  <span className={step.done ? 'line-through text-slate-400' : 'font-medium'}>
                    {step.label}
                  </span>
                </div>
                {!step.done && (
                  <Link
                    to={step.to}
                    className="inline-flex items-center gap-1 font-semibold text-indigo-600 hover:underline pl-6"
                  >
                    {step.cta} <ArrowRight className="h-3 w-3" />
                  </Link>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Core Status Summary (4 Consolidated Cards) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* 1. Profile & Resume */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Profile &amp; Resume
              </span>
              <span className="text-sm font-bold text-indigo-600">{data.completion.percentage}%</span>
            </div>
            <div className="mt-2.5 h-2 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-indigo-600 transition-all duration-300"
                style={{ width: `${data.completion.percentage}%` }}
              />
            </div>
            <p className="mt-2.5 text-xs text-slate-600 truncate flex items-center gap-1.5">
              <FileText className="h-3.5 w-3.5 text-slate-400 shrink-0" />
              {data.activeResume
                ? `${data.activeResume.originalFilename} (${formatStatus(data.activeResume.processingStatus)})`
                : 'No resume uploaded'}
            </p>
          </div>
          <Link to="/profile" className="mt-3 text-xs font-semibold text-indigo-600 hover:underline">
            Manage profile &rarr;
          </Link>
        </div>

        {/* 2. Career Readiness & Evidence */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Readiness &amp; Evidence
              </span>
              <ShieldCheck className="h-4 w-4 text-indigo-600" />
            </div>
            {topReadiness ? (
              <div className="mt-2.5">
                <p className="text-sm font-bold text-slate-900 truncate">{topReadiness.classification}</p>
                <p className="text-xs text-slate-500 mt-0.5 truncate">
                  {topReadiness.targetRole} · {topReadiness.evidencePoints}/100 evidence pts
                </p>
              </div>
            ) : (
              <div className="mt-2.5">
                <p className="text-sm font-bold text-slate-900">
                  {intel?.evidenceSummary.assessedSkillsCount ?? 0} Assessed ·{' '}
                  {intel?.evidenceSummary.projectEvidencedSkillsCount ?? 0} Project-Evidenced
                </p>
                <p className="text-xs text-slate-500 mt-0.5">
                  {intel?.evidenceSummary.claimedSkillsCount ?? 0} claimed skill(s)
                </p>
              </div>
            )}
          </div>
          <Link to="/readiness" className="mt-3 text-xs font-semibold text-indigo-600 hover:underline">
            View readiness &rarr;
          </Link>
        </div>

        {/* 3. Active Learning & Prep */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Learning &amp; Prep
              </span>
              <Map className="h-4 w-4 text-emerald-600" />
            </div>
            <p className="mt-2.5 text-lg font-bold text-slate-900">
              {roadmapsCount} Roadmap{roadmapsCount === 1 ? '' : 's'}
            </p>
            <p className="text-xs text-slate-500 mt-0.5">
              {assessmentsCount} assessment(s) · {intel?.interviewSignals.completedMockCount ?? 0} mock(s)
            </p>
          </div>
          <Link to="/prep-dashboard" className="mt-3 text-xs font-semibold text-indigo-600 hover:underline">
            Open prep hub &rarr;
          </Link>
        </div>

        {/* 4. Target Roles & Applications */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Jobs &amp; Applications
              </span>
              <Target className="h-4 w-4 text-amber-600" />
            </div>
            <p className="mt-2.5 text-lg font-bold text-slate-900">
              {targetJobsCount} Saved · {submittedApps} Applied
            </p>
            <p className="text-xs text-slate-500 mt-0.5">
              {intel?.outcomeSignals.interviewsCount ?? 0} interview(s) ·{' '}
              {intel?.outcomeSignals.offersCount ?? 0} offer(s)
            </p>
          </div>
          <Link to="/jobs" className="mt-3 text-xs font-semibold text-indigo-600 hover:underline">
            Track applications &rarr;
          </Link>
        </div>
      </div>

      {/* Unified Career Snapshot Intelligence Panel */}
      {intel && (
        <section className="bg-white rounded-xl border border-slate-200 p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-indigo-600" />
                <h2 className="text-base font-bold text-slate-900">
                  Recommended Next Actions &amp; Skill Intelligence
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-50 text-indigo-700">
                  v{intel.version} · {intel.freshnessStatus}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Synchronized recommendations computed from your Career Snapshot across profile, resume, assessments, interviews, and applications.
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

          {/* Evidence Distinction Bar */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="rounded-lg border border-slate-200 p-3">
              <p className="text-[11px] text-slate-500">Claimed Skills</p>
              <p className="text-lg font-bold text-slate-900 mt-0.5">
                {intel.evidenceSummary.claimedSkillsCount}
              </p>
              <p className="text-[10px] text-slate-400">From profile / resume</p>
            </div>
            <div className="rounded-lg border border-slate-200 p-3">
              <p className="text-[11px] text-slate-500">Project-Evidenced</p>
              <p className="text-lg font-bold text-emerald-700 mt-0.5">
                {intel.evidenceSummary.projectEvidencedSkillsCount}
              </p>
              <p className="text-[10px] text-slate-400">Applied in work / projects</p>
            </div>
            <div className="rounded-lg border border-slate-200 p-3">
              <p className="text-[11px] text-slate-500">Assessed Skills</p>
              <p className="text-lg font-bold text-indigo-700 mt-0.5">
                {intel.evidenceSummary.assessedSkillsCount}
              </p>
              <p className="text-[10px] text-slate-400">Evaluated via quizzes</p>
            </div>
            <div className="rounded-lg border border-slate-200 p-3">
              <p className="text-[11px] text-slate-500">Learning Activities</p>
              <p className="text-lg font-bold text-amber-700 mt-0.5">
                {intel.evidenceSummary.learningCompletedSkillsCount}
              </p>
              <p className="text-[10px] text-slate-400">Needs quiz/project proof</p>
            </div>
          </div>

          {/* Next Best Actions + Skill Gaps */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2 space-y-2.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                What You Should Do Next
              </p>
              {intel.recommendedNextActions.length === 0 ? (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
                  No urgent gaps flagged right now. Explore{' '}
                  <Link to="/discover" className="text-indigo-600 font-semibold hover:underline">
                    Discover Jobs
                  </Link>{' '}
                  or practice a{' '}
                  <Link to="/mock-interview" className="text-indigo-600 font-semibold hover:underline">
                    Mock Interview
                  </Link>
                  .
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {intel.recommendedNextActions.slice(0, 4).map((act) => (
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
              )}
            </div>

            {/* Skill Gaps & Attention Areas */}
            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Skills Needing Attention
              </p>
              <div className="rounded-lg border border-slate-200 p-4 space-y-3 text-xs">
                {recurringMissing.length === 0 && weakTopics.length === 0 ? (
                  <p className="text-slate-500">
                    Add a target job or complete an assessment to surface skill-gap priorities here.
                  </p>
                ) : (
                  <>
                    {recurringMissing.length > 0 && (
                      <div>
                        <p className="font-semibold text-slate-700 mb-1.5 flex items-center gap-1">
                          <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                          Missing in Target Jobs
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {recurringMissing.slice(0, 5).map((item) => (
                            <span
                              key={item.skill}
                              className="px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-900 font-medium"
                            >
                              {item.skill} ({item.count})
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {weakTopics.length > 0 && (
                      <div>
                        <p className="font-semibold text-slate-700 mb-1.5">Weak Quiz Topics</p>
                        <div className="flex flex-wrap gap-1.5">
                          {weakTopics.slice(0, 4).map((w) => (
                            <span
                              key={w.normalizedSkill}
                              className="px-2 py-0.5 rounded bg-rose-50 border border-rose-200 text-rose-800 font-medium"
                            >
                              {w.topic} ({w.latestAccuracy ?? 0}%)
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="pt-2 border-t border-slate-100 flex flex-wrap gap-3">
                      <Link
                        to="/roadmaps"
                        className="font-semibold text-indigo-600 hover:underline"
                      >
                        Build Roadmap &rarr;
                      </Link>
                      <Link
                        to="/assessments"
                        className="font-semibold text-indigo-600 hover:underline"
                      >
                        Practice Quiz &rarr;
                      </Link>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>

          {intel.outcomeSignals.outcomeAdjustedInsights.length > 0 && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-1">
              <p className="font-semibold text-slate-800">Application Outcome Signals</p>
              {intel.outcomeSignals.outcomeAdjustedInsights.map((insight) => (
                <p key={insight} className="text-slate-600">
                  &bull; {insight}
                </p>
              ))}
              <p className="text-[11px] text-slate-400 italic pt-0.5">
                {intel.outcomeSignals.guardrailNote}
              </p>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
