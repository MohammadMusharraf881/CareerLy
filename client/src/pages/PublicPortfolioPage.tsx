import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { MapPin, ExternalLink } from 'lucide-react';
import { api } from '../api/client';

export function PublicPortfolioPage() {
  const { slug } = useParams<{ slug: string }>();
  const [portfolio, setPortfolio] = useState<any>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!slug) return;
    api.ecosystem
      .getPublicPortfolio(slug)
      .then((res) => setPortfolio(res.portfolio))
      .catch(() => setError('This Careerly portfolio is private or does not exist.'))
      .finally(() => setLoading(false));
  }, [slug]);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-sm text-slate-500">
        Loading portfolio...
      </div>
    );
  }

  if (error || !portfolio) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 text-center">
        <p className="text-base font-semibold text-slate-900">{error}</p>
        <Link to="/login" className="mt-4 text-sm font-semibold text-indigo-600 hover:underline">
          Go to Careerly
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 py-10 px-4">
      <div className="max-w-3xl mx-auto space-y-6">
        <header className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8">
          <h1 className="text-2xl font-bold text-slate-900">{portfolio.fullName}</h1>
          {portfolio.headline && (
            <p className="text-base font-medium text-indigo-700 mt-1">{portfolio.headline}</p>
          )}
          {portfolio.location && (
            <p className="text-xs text-slate-500 mt-2 inline-flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5" />
              {portfolio.location}
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-3 text-xs font-semibold text-indigo-600">
            {portfolio.links.linkedinUrl && (
              <a href={portfolio.links.linkedinUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:underline">
                LinkedIn <ExternalLink className="h-3 w-3" />
              </a>
            )}
            {portfolio.links.githubUrl && (
              <a href={portfolio.links.githubUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:underline">
                GitHub <ExternalLink className="h-3 w-3" />
              </a>
            )}
            {portfolio.links.portfolioUrl && (
              <a href={portfolio.links.portfolioUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:underline">
                Website <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>
        </header>

        {portfolio.summary && (
          <section className="bg-white rounded-2xl border border-slate-200 p-6">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500 mb-2">About</h2>
            <p className="text-sm text-slate-700 leading-relaxed">{portfolio.summary}</p>
          </section>
        )}

        {portfolio.projects && portfolio.projects.length > 0 && (
          <section className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500">Projects</h2>
            {portfolio.projects.map((p: any) => (
              <div key={p.id} className="border-b border-slate-100 pb-3 last:border-0 last:pb-0">
                <h3 className="text-sm font-bold text-slate-900">{p.title}</h3>
                {p.description && <p className="text-sm text-slate-600 mt-1">{p.description}</p>}
                {p.technologies?.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {p.technologies.map((t: string) => (
                      <span key={t} className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 text-xs">
                        {t}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </section>
        )}

        {portfolio.workExperience && portfolio.workExperience.length > 0 && (
          <section className="bg-white rounded-2xl border border-slate-200 p-6 space-y-3">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500">Experience</h2>
            {portfolio.workExperience.map((w: any) => (
              <div key={w.id}>
                <p className="text-sm font-bold text-slate-900">
                  {w.jobTitle} — {w.company}
                </p>
                <p className="text-xs text-slate-500">
                  {w.startDate} – {w.isCurrent ? 'Present' : w.endDate}
                </p>
              </div>
            ))}
          </section>
        )}

        {portfolio.education && portfolio.education.length > 0 && (
          <section className="bg-white rounded-2xl border border-slate-200 p-6 space-y-2">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500">Education</h2>
            {portfolio.education.map((e: any) => (
              <p key={e.id} className="text-sm text-slate-800">
                <strong>{e.degree}</strong> {e.specialization ? `in ${e.specialization}` : ''} — {e.institution}
              </p>
            ))}
          </section>
        )}
      </div>
    </div>
  );
}
