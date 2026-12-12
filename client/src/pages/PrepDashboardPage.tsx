import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Compass,
  ArrowRight,
  CheckCircle2,
  Bookmark,
  FileEdit,
  AlertCircle,
  Award,
} from 'lucide-react';
import { api } from '../api/client';

export function PrepDashboardPage() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api.prep
      .dashboard()
      .then(setData)
      .catch((err) => setError(err.message || 'Failed to load preparation dashboard.'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-8 bg-slate-200 rounded w-64" />
        <div className="h-36 bg-slate-200 rounded-xl" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-rose-800 flex items-center gap-3">
        <AlertCircle className="h-5 w-5 shrink-0" />
        <span>{error || 'Unable to load preparation dashboard.'}</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Preparation &amp; Progress Hub
          </h1>
          {data.snapshotMeta && (
            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-50 text-indigo-700">
              Snapshot v{data.snapshotMeta.version} · {data.snapshotMeta.freshnessStatus}
            </span>
          )}
        </div>
        <p className="mt-1 text-sm text-slate-500">
          Powered by your unified Career Snapshot: what should you do next to become better prepared for your target job?
        </p>
      </div>

      {/* Primary Next Action */}
      <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="h-10 w-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
            <Compass className="h-5 w-5" />
          </div>
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-700">
              Recommended Next Step
            </span>
            <h2 className="text-lg font-bold text-slate-900 mt-0.5">
              {data.primaryNextAction.title}
            </h2>
            <p className="text-sm text-slate-700 mt-1">{data.primaryNextAction.reason}</p>
            {Array.isArray(data.primaryNextAction.supportingEvidence) &&
              data.primaryNextAction.supportingEvidence.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {data.primaryNextAction.supportingEvidence.map((ev: string) => (
                    <span
                      key={ev}
                      className="text-[10px] px-2 py-0.5 rounded bg-white border border-indigo-200 text-indigo-800 font-medium"
                    >
                      {ev}
                    </span>
                  ))}
                </div>
              )}
          </div>
        </div>
        <Link
          to={data.primaryNextAction.path}
          className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 shrink-0"
        >
          <span>{data.primaryNextAction.cta}</span>
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>

      {/* Readiness Distinction */}
      <div className="bg-white rounded-xl border border-slate-200 p-5">
        <div className="flex items-center gap-2 mb-3">
          <Award className="h-4 w-4 text-indigo-600" />
          <h2 className="text-sm font-semibold text-slate-900">
            Readiness &amp; Evidence Breakdown
          </h2>
        </div>
        <p className="text-xs text-slate-500 mb-4">
          Careerly separates completing learning tasks from demonstrating knowledge in quizzes, claiming skills in your profile, and evidencing skills in projects.
        </p>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-lg border border-slate-200 p-3.5">
            <p className="text-xs text-slate-500">Learning Tasks Completed</p>
            <p className="text-xl font-bold text-slate-900 mt-1">
              {data.readinessDistinction.learningActivitiesCompleted}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 p-3.5">
            <p className="text-xs text-slate-500">Assessments Passed (&ge;70%)</p>
            <p className="text-xl font-bold text-slate-900 mt-1">
              {data.readinessDistinction.assessmentsPassedCount}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 p-3.5">
            <p className="text-xs text-slate-500">Profile Claimed Skills</p>
            <p className="text-xl font-bold text-slate-900 mt-1">
              {data.readinessDistinction.profileClaimedSkillsCount}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 p-3.5">
            <p className="text-xs text-slate-500">Project-Evidenced Tech</p>
            <p className="text-xl font-bold text-slate-900 mt-1">
              {data.readinessDistinction.experienceEvidencedSkillsCount}
            </p>
          </div>
        </div>
      </div>

      {/* Grid: Roadmaps, Resume Progress, Weak Topics, Bookmarks */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Pending Learning Tasks */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">Pending Learning Activities</h3>
            <Link to="/roadmaps" className="text-xs font-semibold text-indigo-600 hover:underline">
              View Roadmaps
            </Link>
          </div>
          {data.pendingLearningTasks.length === 0 ? (
            <p className="text-sm text-slate-500">No pending roadmap tasks.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {data.pendingLearningTasks.map((t: any) => (
                <li key={t.id} className="flex items-start gap-2 text-slate-700">
                  <CheckCircle2 className="h-4 w-4 text-slate-300 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-medium text-slate-900">{t.title}</p>
                    <p className="text-xs text-slate-500">
                      {t.roadmapTitle} · Week {t.weekNumber} · ~{t.estimatedHours}h
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Weak Topics & Bookmarks */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900">
            Areas Needing Revision &amp; Bookmarks
          </h3>

          <div className="space-y-2 text-xs">
            <p className="font-semibold text-slate-600">Weak Assessment Topics:</p>
            {data.weakAssessmentTopics.length === 0 ? (
              <p className="text-slate-500">None flagged yet.</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {data.weakAssessmentTopics.map((t: string) => (
                  <span key={t} className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 font-medium">
                    {t}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-1 text-xs">
            <p className="font-semibold text-slate-600">Weak Interview Patterns:</p>
            {data.interviewDimensions &&
              data.interviewDimensions.technicalKnowledgeAvg !== null && (
                <p className="text-[11px] text-slate-500 pb-1">
                  Dimensions — Technical: <strong>{data.interviewDimensions.technicalKnowledgeAvg}/100</strong> ·
                  Communication: <strong>{data.interviewDimensions.communicationAvg}/100</strong> ·
                  Problem Solving: <strong>{data.interviewDimensions.problemSolvingAvg}/100</strong>
                </p>
              )}
            {data.weakInterviewTopics.length === 0 ? (
              <p className="text-slate-500">Complete a mock interview to surface patterns.</p>
            ) : (
              <ul className="list-disc list-inside text-slate-700 space-y-0.5">
                {data.weakInterviewTopics.map((w: string) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex flex-wrap gap-4 pt-2 border-t border-slate-100 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <Bookmark className="h-3.5 w-3.5 text-amber-600" />
              {data.bookmarkedInterviewCount} Interview Bookmarks
            </span>
            <span className="inline-flex items-center gap-1.5">
              <FileEdit className="h-3.5 w-3.5 text-indigo-600" />
              {data.resumeImprovement.versionsCount} Resume Version(s) (
              {data.resumeImprovement.resolvedSuggestions}/{data.resumeImprovement.totalSuggestions}{' '}
              suggestions reviewed)
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
