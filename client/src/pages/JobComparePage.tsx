import { useEffect, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { Scale, ArrowLeft } from 'lucide-react';
import { api } from '../api/client';
import { useToast } from '../context/ToastContext';
import type { DiscoveredJob } from '../types';

export function JobComparePage() {
  const [searchParams] = useSearchParams();
  const { showToast } = useToast();
  const [allJobs, setAllJobs] = useState<DiscoveredJob[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>(() => {
    const raw = searchParams.get('ids');
    return raw ? raw.split(',').filter(Boolean) : [];
  });
  const [comparison, setComparison] = useState<{
    jobs: DiscoveredJob[];
    summary: {
      mostAlignedLabel: string;
      goalAlignedLabel: string;
      mostPrepLabel: string;
      tradeoffs: string[];
    };
  } | null>(null);

  useEffect(() => {
    api.discovery
      .search({ limit: 30 })
      .then((res) => setAllJobs(res.jobs))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (selectedIds.length >= 2) {
      api.discovery
        .compare(selectedIds)
        .then(setComparison)
        .catch(() => showToast('Could not compare selected jobs.', 'error'));
    } else {
      setComparison(null);
    }
  }, [selectedIds.join(',')]);

  const toggle = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <Scale className="h-6 w-6 text-indigo-600" />
            Job Comparison
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Select two or more opportunities to compare alignment, skill gaps, and trade-offs side by side.
          </p>
        </div>
        <Link to="/discover" className="inline-flex items-center gap-1 text-sm text-indigo-600 font-medium">
          <ArrowLeft className="h-4 w-4" />
          Discover Jobs
        </Link>
      </div>

      {/* Selector */}
      <div className="bg-white rounded-xl border border-slate-200 p-4">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
          Select Jobs to Compare ({selectedIds.length} selected)
        </p>
        <div className="flex flex-wrap gap-2">
          {allJobs.map((j) => {
            const active = selectedIds.includes(j.id);
            return (
              <button
                key={j.id}
                type="button"
                onClick={() => toggle(j.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium border ${
                  active
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {j.title} — {j.company}
              </button>
            );
          })}
        </div>
      </div>

      {comparison && (
        <>
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-5 space-y-2 text-sm">
            <p className="font-bold text-slate-900">Comparison Summary</p>
            <p>
              <strong>Most Aligned with Current Profile:</strong> {comparison.summary.mostAlignedLabel}
            </p>
            <p>
              <strong>Best Alignment with Goals:</strong> {comparison.summary.goalAlignedLabel}
            </p>
            <p>
              <strong>Requires Most Preparation:</strong> {comparison.summary.mostPrepLabel}
            </p>
            {comparison.summary.tradeoffs.map((t) => (
              <p key={t} className="text-xs text-slate-700">
                • {t}
              </p>
            ))}
          </div>

          <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="p-3 font-semibold text-slate-600">Attribute</th>
                  {comparison.jobs.map((j) => (
                    <th key={j.id} className="p-3 font-bold text-slate-900">
                      {j.title}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <tr>
                  <td className="p-3 font-medium text-slate-500">Company</td>
                  {comparison.jobs.map((j) => (
                    <td key={j.id} className="p-3">{j.company}</td>
                  ))}
                </tr>
                <tr>
                  <td className="p-3 font-medium text-slate-500">Location &amp; Mode</td>
                  {comparison.jobs.map((j) => (
                    <td key={j.id} className="p-3 capitalize">
                      {j.location || 'Remote'} ({j.workArrangement})
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="p-3 font-medium text-slate-500">Experience</td>
                  {comparison.jobs.map((j) => (
                    <td key={j.id} className="p-3">{j.experienceLevel} yrs</td>
                  ))}
                </tr>
                <tr>
                  <td className="p-3 font-medium text-slate-500">Profile Fit</td>
                  {comparison.jobs.map((j) => (
                    <td key={j.id} className="p-3 font-bold text-indigo-700">
                      {j.match?.score ?? 0}% ({j.match?.readinessGuidance.replace(/_/g, ' ')})
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="p-3 font-medium text-slate-500">Missing Critical Skills</td>
                  {comparison.jobs.map((j) => (
                    <td key={j.id} className="p-3 text-amber-800">
                      {j.match?.missingCriticalSkills.join(', ') || 'None'}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
