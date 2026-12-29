import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  Bot,
  Briefcase,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  Layers,
  Map,
  PlayCircle,
  Search,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { PublicFooter, PublicNavbar } from '../components/PublicNav';

const WORKFLOW_PREVIEWS = [
  {
    id: 'profile',
    step: '01',
    label: 'Resume & Profile',
    title: 'Turn an unstructured resume into a verified career profile',
    description:
      'Upload your PDF or DOCX resume to extract education, skills, projects, and work experience into an editable structure. Every skill distinguishes between claimed, project-evidenced, learning-completed, and assessed.',
    bullets: [
      'Private encrypted storage with safe version replacement',
      'Review and edit extracted fields before saving',
      'Job-specific resume studio without inventing skills or metrics',
    ],
    ctaLabel: 'Open Resume Upload',
    ctaTo: '/resume',
  },
  {
    id: 'discovery',
    step: '02',
    label: 'India Job Discovery',
    title: 'Discover opportunities across Bengaluru, Hyderabad, Pune, Delhi NCR & Remote India',
    description:
      'Search and filter verified opportunities from public job boards and official company career feeds. Compare roles side-by-side and see explainable skill matches and gaps before applying.',
    bullets: [
      'City alias recognition (Bengaluru/Bangalore, Gurugram/Gurgaon, Delhi NCR)',
      'Explainable match breakdown: matched, missing critical, and optional skills',
      'Integrated application tracker from Saved through Offer',
    ],
    ctaLabel: 'Explore Job Discovery',
    ctaTo: '/discover',
  },
  {
    id: 'prep',
    step: '03',
    label: 'Targeted Preparation',
    title: 'Close skill gaps with weekly roadmaps, assessments, and mock interviews',
    description:
      'Convert missing job requirements and weak assessment topics into structured weekly learning tasks, practice MCQs, and multi-turn technical or HR mock interviews.',
    bullets: [
      'Dynamic AI-generated MCQs with explanations and weak-topic tracking',
      'Multi-turn text and voice-supported mock interviews with feedback',
      'Career Companion grounded strictly in your real profile and activity',
    ],
    ctaLabel: 'Try Assessment Practice',
    ctaTo: '/assessments',
  },
  {
    id: 'intelligence',
    step: '04',
    label: 'Career Intelligence',
    title: 'Track readiness, application funnel conversion, and next-best actions',
    description:
      'Your Career Snapshot aggregates profile data, assessments, mock interviews, and application outcomes into clear, evidence-based readiness indicators and next steps.',
    bullets: [
      'Real application funnel metrics (Applied → Assessment → Interview → Offer)',
      'Role readiness checks without fabricated hiring probabilities',
      'Public career portfolio showcase with granular section privacy',
    ],
    ctaLabel: 'View Readiness & Analytics',
    ctaTo: '/readiness',
  },
];

const CORE_CAPABILITIES = [
  {
    icon: FileText,
    title: 'Structured Resume Intelligence',
    description:
      'Extract PDF/DOCX resumes into an editable career profile and tailor bullets to target job descriptions without fabricated claims.',
    to: '/resume-improvement',
  },
  {
    icon: Search,
    title: 'India-First Job Discovery',
    description:
      'Filter opportunities by Indian tech hubs, remote/hybrid India, experience range, and salary with transparent match explanations.',
    to: '/discover',
  },
  {
    icon: Map,
    title: 'Personalized Learning Roadmaps',
    description:
      'Generate weekly skill-building schedules tied directly to your target roles and assessment weak topics.',
    to: '/roadmaps',
  },
  {
    icon: PlayCircle,
    title: 'Adaptive Mock Interviews',
    description:
      'Practice multi-turn technical, HR, and project interviews with structured criteria scoring and optional voice delivery feedback.',
    to: '/mock-interview',
  },
  {
    icon: ClipboardCheck,
    title: 'Dynamic Skill Assessments',
    description:
      'Test SQL, Python, Java, React, and aptitude skills with explanations that feed directly into your Skill Evidence profile.',
    to: '/assessments',
  },
  {
    icon: BarChart3,
    title: 'Application Funnel & Readiness',
    description:
      'Track applications, record outcomes, and review evidence-backed role readiness and next-best actions.',
    to: '/career-analytics',
  },
];

const AUDIENCES = [
  'College students & fresh graduates',
  'Entry-level & early-career engineers',
  'Working professionals preparing to switch roles',
  'Career switchers building verifiable project evidence',
];

export function LandingPage() {
  const { user } = useAuth();
  const [activeTabId, setActiveTabId] = useState(WORKFLOW_PREVIEWS[0].id);
  const activePreview =
    WORKFLOW_PREVIEWS.find((item) => item.id === activeTabId) ?? WORKFLOW_PREVIEWS[0];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <PublicNavbar />

      <main className="flex-1">
        {/* Hero */}
        <section className="border-b border-slate-200 bg-white">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20">
            <div className="grid gap-10 lg:grid-cols-12 lg:items-center">
              <div className="lg:col-span-7">
                <div className="inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Built for the Indian Job Market</span>
                </div>

                <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-900 sm:text-5xl sm:leading-tight">
                  From resume to job-ready — one connected career platform.
                </h1>

                <p className="mt-4 max-w-2xl text-base leading-relaxed text-slate-600 sm:text-lg">
                  Careerly connects your career profile, skill evidence, India-focused job discovery,
                  personalized learning roadmaps, mock interviews, and application tracking in one
                  transparent workspace.
                </p>

                <div className="mt-8 flex flex-wrap items-center gap-3">
                  {user ? (
                    <Link
                      to="/dashboard"
                      className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 transition-colors"
                    >
                      <span>Go to Your Dashboard</span>
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  ) : (
                    <>
                      <Link
                        to="/register"
                        className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 transition-colors"
                      >
                        <span>Create Free Account</span>
                        <ArrowRight className="h-4 w-4" />
                      </Link>
                      <Link
                        to="/login"
                        className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
                      >
                        <span>Log in</span>
                      </Link>
                    </>
                  )}
                  <Link
                    to="/how-it-works"
                    className="inline-flex items-center gap-1.5 px-3 py-3 text-sm font-semibold text-indigo-600 hover:text-indigo-700"
                  >
                    <span>See how it works</span>
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>

                <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-xs font-medium text-slate-500">
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="h-4 w-4 text-emerald-600" />
                    No fabricated skills or fake ATS scores
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Layers className="h-4 w-4 text-indigo-600" />
                    Evidence-based skill & readiness tracking
                  </span>
                </div>
              </div>

              <div className="lg:col-span-5">
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6 shadow-sm">
                  <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
                    Connected Career Loop
                  </p>
                  <h2 className="mt-1 text-lg font-semibold text-slate-900">
                    Who Careerly is built for
                  </h2>
                  <ul className="mt-4 space-y-2.5">
                    {AUDIENCES.map((item) => (
                      <li key={item} className="flex items-start gap-2.5 text-sm text-slate-700">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>

                  <div className="mt-6 rounded-xl border border-slate-200 bg-white p-4">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                      <Bot className="h-4 w-4 text-indigo-600" />
                      <span>Career Snapshot Intelligence</span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                      Every skill in Careerly tracks whether it is <strong>Claimed</strong>,{' '}
                      <strong>Project-Evidenced</strong>, <strong>Learning-Completed</strong>, or{' '}
                      <strong>Assessment-Verified</strong> — so your preparation targets real gaps.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Interactive Public Walkthrough Preview */}
        <section id="preview" className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
                Interactive Platform Preview
              </p>
              <h2 className="mt-1 text-2xl font-bold text-slate-900">
                Explore the 4 stages of Careerly
              </h2>
            </div>
            <Link
              to="/features"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-600 hover:text-indigo-700"
            >
              <span>Browse all features</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-12">
            <div className="space-y-2 lg:col-span-4">
              {WORKFLOW_PREVIEWS.map((item) => {
                const active = item.id === activePreview.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTabId(item.id)}
                    className={`w-full rounded-xl border p-4 text-left transition-colors ${
                      active
                        ? 'border-indigo-300 bg-white shadow-sm ring-1 ring-indigo-500/20'
                        : 'border-slate-200 bg-white/70 hover:bg-white'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`inline-flex h-6 w-6 items-center justify-center rounded-md text-xs font-bold ${
                          active ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {item.step}
                      </span>
                      <span className="text-sm font-semibold text-slate-900">{item.label}</span>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 lg:col-span-8">
              <span className="inline-flex rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                Stage {activePreview.step} · {activePreview.label}
              </span>
              <h3 className="mt-3 text-xl font-bold text-slate-900">{activePreview.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                {activePreview.description}
              </p>

              <ul className="mt-5 space-y-2.5 border-t border-slate-100 pt-5">
                {activePreview.bullets.map((b) => (
                  <li key={b} className="flex items-start gap-2.5 text-sm text-slate-700">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
                    <span>{b}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-6 flex flex-wrap items-center gap-3">
                <Link
                  to={activePreview.ctaTo}
                  className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 transition-colors"
                >
                  <span>{activePreview.ctaLabel}</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
                {!user && (
                  <span className="text-xs text-slate-500">
                    Sign in required to save personal data in this workspace module.
                  </span>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Feature Grid */}
        <section className="border-t border-slate-200 bg-white">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
            <div className="max-w-2xl">
              <h2 className="text-2xl font-bold text-slate-900">
                Everything you need to prepare and apply with clarity
              </h2>
              <p className="mt-2 text-sm text-slate-600">
                Explore each module below. Informational pages are open to everyone; personal
                workspaces require a free Careerly account.
              </p>
            </div>

            <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {CORE_CAPABILITIES.map((cap) => {
                const Icon = cap.icon;
                return (
                  <div
                    key={cap.title}
                    className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50/60 p-6 transition-colors hover:bg-white hover:shadow-sm"
                  >
                    <div>
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                        <Icon className="h-5 w-5" />
                      </div>
                      <h3 className="mt-4 text-base font-semibold text-slate-900">{cap.title}</h3>
                      <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                        {cap.description}
                      </p>
                    </div>
                    <Link
                      to={cap.to}
                      className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-600 hover:text-indigo-700"
                    >
                      <span>Open module</span>
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Bottom CTA */}
        <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <div className="rounded-2xl border border-indigo-200 bg-indigo-600 p-8 text-white shadow-sm sm:flex sm:items-center sm:justify-between sm:p-10">
            <div className="max-w-xl">
              <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-indigo-100">
                <Briefcase className="h-4 w-4" />
                <span>Ready to get started?</span>
              </div>
              <h2 className="mt-2 text-2xl font-bold">
                Build your structured Careerly profile in minutes
              </h2>
              <p className="mt-2 text-sm text-indigo-100">
                Upload your resume, inspect your skill gaps against real job descriptions, and
                start preparing with a clear roadmap.
              </p>
            </div>
            <div className="mt-6 flex flex-wrap gap-3 sm:mt-0">
              {user ? (
                <Link
                  to="/dashboard"
                  className="inline-flex items-center gap-2 rounded-lg bg-white px-5 py-2.5 text-sm font-semibold text-indigo-700 hover:bg-indigo-50"
                >
                  <span>Open Dashboard</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              ) : (
                <>
                  <Link
                    to="/register"
                    className="inline-flex items-center gap-2 rounded-lg bg-white px-5 py-2.5 text-sm font-semibold text-indigo-700 hover:bg-indigo-50"
                  >
                    <span>Create Free Account</span>
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                  <Link
                    to="/login"
                    className="inline-flex items-center gap-2 rounded-lg border border-indigo-400 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500"
                  >
                    <span>Log in</span>
                  </Link>
                </>
              )}
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
