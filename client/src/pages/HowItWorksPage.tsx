import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Lock, ShieldCheck } from 'lucide-react';
import { PublicFooter, PublicNavbar } from '../components/PublicNav';
import { useAuth } from '../context/AuthContext';

const STEPS = [
  {
    number: '1',
    title: 'Create your account & upload your resume',
    detail:
      'Register with email and password (protected by scrypt hashing and HTTP-only session cookies). Upload a PDF or DOCX resume to extract your education, experience, skills, and projects into an editable profile.',
    to: '/resume',
  },
  {
    number: '2',
    title: 'Discover relevant jobs in India',
    detail:
      'Filter opportunities across major Indian cities (Bengaluru, Hyderabad, Pune, Mumbai, Delhi NCR) or Remote India. Every job card explains which requirements you satisfy and which critical skills are missing.',
    to: '/discover',
  },
  {
    number: '3',
    title: 'Close real skill gaps with roadmaps & practice',
    detail:
      'Generate weekly learning roadmaps from missing skills, take dynamic SQL/Python/Java/React assessments, and run multi-turn mock interviews. Weak topics automatically inform future preparation.',
    to: '/roadmaps',
  },
  {
    number: '4',
    title: 'Tailor your resume & track applications',
    detail:
      'Use Resume Studio to tighten bullet points for a specific job without inventing skills. Track every application from Saved to Offer and inspect your conversion funnel in Career Analytics.',
    to: '/jobs',
  },
];

const PRINCIPLES = [
  'Claimed resume skills are never treated as verified proficiency until demonstrated.',
  'Completing a learning resource marks learning progress, not automatic mastery.',
  'Careerly never invents fake job listings, fake metrics, or hiring probabilities.',
  'Your resumes and career data remain private and strictly isolated to your account.',
];

export function HowItWorksPage() {
  const { user } = useAuth();

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <PublicNavbar />

      <main className="flex-1 mx-auto w-full max-w-4xl px-4 py-12 sm:px-6">
        <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
          How Careerly Works
        </p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
          One connected workflow from resume to offer
        </h1>
        <p className="mt-3 text-base text-slate-600">
          Instead of disconnected tools, Careerly maintains a single Career Snapshot for your
          account so every assessment, mock interview, and job application informs your next step.
        </p>

        <div className="mt-10 space-y-5">
          {STEPS.map((step) => (
            <div
              key={step.number}
              className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:flex sm:items-start sm:gap-5"
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-sm font-bold text-white">
                {step.number}
              </div>
              <div className="mt-3 sm:mt-0 flex-1">
                <h2 className="text-lg font-semibold text-slate-900">{step.title}</h2>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{step.detail}</p>
                <Link
                  to={step.to}
                  className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-600 hover:text-indigo-700"
                >
                  <span>Go to step {step.number}</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>
          ))}
        </div>

        <section className="mt-10 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <ShieldCheck className="h-5 w-5 text-emerald-600" />
            <span>Careerly Transparency & Privacy Commitments</span>
          </div>
          <ul className="mt-4 space-y-2.5">
            {PRINCIPLES.map((p) => (
              <li key={p} className="flex items-start gap-2.5 text-sm text-slate-700">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span>{p}</span>
              </li>
            ))}
          </ul>

          <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-6">
            {user ? (
              <Link
                to="/dashboard"
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
              >
                <span>Open Dashboard</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <>
                <Link
                  to="/register"
                  className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
                >
                  <span>Create Free Account</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  to="/login"
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Lock className="h-4 w-4" />
                  <span>Log in</span>
                </Link>
              </>
            )}
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
