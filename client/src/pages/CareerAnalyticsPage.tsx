import { useEffect, useState } from 'react';
import { BarChart3, Filter, AlertCircle, TrendingUp, FileText } from 'lucide-react';
import { api, ApiError } from '../api/client';
import { useToast } from '../context/ToastContext';
import type { TargetJob } from '../types';
import { ErrorStateCard, LoadingSkeleton } from '../components/ui/StateBanner';

export function CareerAnalyticsPage() {
  const { showToast } = useToast();
  const [period, setPeriod] = useState<'7d' | '30d' | '90d' | 'all' | 'custom'>('30d');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [data, setData] = useState<any>(null);
  const [jobs, setJobs] = useState<TargetJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Outcome recorder state
  const [outcomeJobId, setOutcomeJobId] = useState('');
  const [outcomeType, setOutcomeType] = useState<
    'assessment' | 'interview' | 'offer_received' | 'rejected' | 'withdrawn'
  >('interview');
  const [rejectionReason, setRejectionReason] = useState('');
  const [interviewFeedback, setInterviewFeedback] = useState('');
  const [responseDays, setResponseDays] = useState('');
  const [recording, setRecording] = useState(false);

  const loadAnalytics = () => {
    setLoading(true);
    setError('');
    Promise.all([
      api.intelligence.analytics(period, startDate || undefined, endDate || undefined),
      api.jobs.list(),
    ])
      .then(([aRes, jRes]) => {
        setData(aRes);
        setJobs(jRes.jobs);
        if (!outcomeJobId && jRes.jobs.length > 0) setOutcomeJobId(jRes.jobs[0].id);
      })
      .catch((err) => {
        const msg = err instanceof ApiError ? err.message : 'Failed to load career analytics.';
        setError(msg);
        showToast(msg, 'error');
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadAnalytics();
  }, [period]);

  const handleRecordOutcome = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!outcomeJobId) return;
    setRecording(true);
    try {
      await api.intelligence.recordOutcome({
        targetJobId: outcomeJobId,
        outcome: outcomeType,
        rejectionReason: rejectionReason || undefined,
        interviewFeedback: interviewFeedback || undefined,
        responseDays: responseDays ? Number(responseDays) : null,
      });
      setRejectionReason('');
      setInterviewFeedback('');
      setResponseDays('');
      showToast('Application outcome recorded!', 'success');
      loadAnalytics();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to record outcome.', 'error');
    } finally {
      setRecording(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <BarChart3 className="h-6 w-6 text-indigo-600" />
            Career Analytics &amp; Funnel Intelligence
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Real metrics from your Careerly activity. Explanations always cite sample sizes and denominators.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Filter className="h-4 w-4 text-slate-400" />
          <select
            aria-label="Time period"
            value={period}
            onChange={(e) => setPeriod(e.target.value as any)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium"
          >
            <option value="7d">Last 7 Days (Weekly)</option>
            <option value="30d">Last 30 Days (Monthly)</option>
            <option value="90d">Last 90 Days (Quarterly)</option>
            <option value="all">All Time</option>
            <option value="custom">Custom Range</option>
          </select>
          {period === 'custom' && (
            <>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="rounded-lg border border-slate-300 px-2 py-1 text-xs"
              />
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="rounded-lg border border-slate-300 px-2 py-1 text-xs"
              />
              <button
                type="button"
                onClick={loadAnalytics}
                className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
              >
                Apply
              </button>
            </>
          )}
        </div>
      </div>

      {loading ? (
        <LoadingSkeleton rows={3} />
      ) : error || !data ? (
        <ErrorStateCard
          message={error || 'Unable to load career analytics.'}
          onRetry={loadAnalytics}
        />
      ) : (
        <>
          {/* Overview Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
            {[
              ['Discovered', data.overview.jobsDiscovered],
              ['Saved Jobs', data.overview.jobsSaved],
              ['Submitted', data.overview.applicationsSubmitted],
              ['Interviews', data.overview.interviewsAttended],
              ['Offers', data.overview.offersReceived],
              ['Learning Done', data.overview.learningActivitiesCompleted],
            ].map(([label, val]) => (
              <div key={String(label)} className="bg-white rounded-xl border border-slate-200 p-4">
                <p className="text-xs text-slate-500">{label}</p>
                <p className="text-2xl font-bold text-slate-900 mt-1">{val}</p>
              </div>
            ))}
          </div>

          {/* Application Funnel Intelligence */}
          <section className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-5 w-5 text-indigo-600" />
              <h2 className="text-base font-bold text-slate-900">Application Funnel Intelligence</h2>
            </div>

            {data.funnel.smallSampleWarning && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 flex items-start gap-2">
                <AlertCircle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                <span>{data.funnel.smallSampleWarning}</span>
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="rounded-lg border border-slate-200 p-3">
                <p className="text-slate-500">App → Assessment</p>
                <p className="text-lg font-bold text-slate-900 mt-0.5">
                  {data.funnel.conversions.applicationToAssessmentPct ?? 'N/A'}%
                </p>
                <p className="text-[11px] text-slate-400 mt-1">
                  {data.funnel.conversions.applicationToAssessmentNote}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 p-3">
                <p className="text-slate-500">Assessment → Interview</p>
                <p className="text-lg font-bold text-slate-900 mt-0.5">
                  {data.funnel.conversions.assessmentToInterviewPct ?? 'N/A'}%
                </p>
                <p className="text-[11px] text-slate-400 mt-1">
                  {data.funnel.conversions.assessmentToInterviewNote}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 p-3">
                <p className="text-slate-500">Interview → Offer</p>
                <p className="text-lg font-bold text-slate-900 mt-0.5">
                  {data.funnel.conversions.interviewToOfferPct ?? 'N/A'}%
                </p>
                <p className="text-[11px] text-slate-400 mt-1">
                  {data.funnel.conversions.interviewToOfferNote}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 p-3">
                <p className="text-slate-500">App → Offer Overall</p>
                <p className="text-lg font-bold text-indigo-700 mt-0.5">
                  {data.funnel.conversions.overallApplicationToOfferPct ?? 'N/A'}%
                </p>
                <p className="text-[11px] text-slate-400 mt-1">
                  {data.funnel.conversions.overallApplicationToOfferNote}
                </p>
              </div>
            </div>
            <p className="text-xs text-slate-500">{data.funnel.incompleteHistoriesNote}</p>
          </section>

          {/* Skill Demand & Resume Performance */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
              <h2 className="text-base font-bold text-slate-900">Skill Demand Intelligence</h2>
              <p className="text-xs text-slate-500">{data.skillDemand.scopeNote}</p>
              <div className="grid grid-cols-2 gap-4 text-xs pt-2">
                <div>
                  <p className="font-semibold text-slate-700 mb-1.5">Most Requested Skills</p>
                  {data.skillDemand.topRequestedSkills.length === 0 ? (
                    <p className="text-slate-400">None yet</p>
                  ) : (
                    <ul className="space-y-1">
                      {data.skillDemand.topRequestedSkills.map((s: any) => (
                        <li key={s.skill} className="flex justify-between">
                          <span>{s.skill}</span>
                          <span className="font-semibold text-slate-500">{s.count}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <div>
                  <p className="font-semibold text-amber-800 mb-1.5">Recurring Missing Skills</p>
                  {data.skillDemand.recurringMissingSkills.length === 0 ? (
                    <p className="text-slate-400">None flagged</p>
                  ) : (
                    <ul className="space-y-1">
                      {data.skillDemand.recurringMissingSkills.map((s: any) => (
                        <li key={s.skill} className="flex justify-between">
                          <span>{s.skill}</span>
                          <span className="font-semibold text-amber-700">{s.count}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </section>

            <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-indigo-600" />
                <h2 className="text-base font-bold text-slate-900">Resume Version Intelligence</h2>
              </div>
              {data.resumePerformance.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No tailored resume versions created yet in Resume Studio.
                </p>
              ) : (
                <div className="space-y-2.5 text-xs">
                  {data.resumePerformance.map((rv: any) => (
                    <div key={rv.versionId} className="rounded-lg border border-slate-200 p-3">
                      <div className="flex justify-between font-semibold text-slate-900">
                        <span>{rv.versionName}</span>
                        <span>
                          {rv.suggestionsAcceptedOrEdited}/{rv.totalSuggestions} improvements applied
                        </span>
                      </div>
                      <p className="text-slate-500 mt-1">{rv.observationNote}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Record Application Outcome */}
          {jobs.length > 0 && (
            <form
              onSubmit={handleRecordOutcome}
              className="bg-white rounded-xl border border-slate-200 p-5 space-y-3"
            >
              <h2 className="text-base font-bold text-slate-900">
                Record Application Outcome &amp; Feedback
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <select
                  aria-label="Select application"
                  value={outcomeJobId}
                  onChange={(e) => setOutcomeJobId(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                >
                  {jobs.map((j) => (
                    <option key={j.id} value={j.id}>
                      {j.title} {j.company ? `— ${j.company}` : ''}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Outcome"
                  value={outcomeType}
                  onChange={(e) => setOutcomeType(e.target.value as any)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                >
                  <option value="assessment">Assessment Received</option>
                  <option value="interview">Interview Invitation</option>
                  <option value="offer_received">Offer Received</option>
                  <option value="rejected">Rejected</option>
                  <option value="withdrawn">Withdrawn</option>
                </select>
                <input
                  type="number"
                  min={0}
                  value={responseDays}
                  onChange={(e) => setResponseDays(e.target.value)}
                  placeholder="Response time (days)"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                  placeholder="Optional rejection reason (if any)"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  value={interviewFeedback}
                  onChange={(e) => setInterviewFeedback(e.target.value)}
                  placeholder="Optional interview feedback or notes"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <button
                type="submit"
                disabled={recording}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                {recording ? 'Recording...' : 'Record Outcome'}
              </button>
            </form>
          )}
        </>
      )}
    </div>
  );
}
