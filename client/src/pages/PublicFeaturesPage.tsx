import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  Bot,
  Building2,
  ClipboardCheck,
  FileEdit,
  FileText,
  Globe,
  Map,
  PlayCircle,
  Search,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { PublicFooter, PublicNavbar } from '../components/PublicNav';
import { useAuth } from '../context/AuthContext';

const FEATURE_GROUPS = [
  {
    category: 'Foundation & Resume Intelligence',
    items: [
      {
        icon: FileText,
        title: 'Resume Upload & Extraction',
        description:
          'Upload PDF or DOCX resumes (up to 4 MB) to extract structured education, work history, skills, projects, and certifications.',
        to: '/resume',
      },
      {
        icon: FileEdit,
        title: 'AI Resume Studio',
        description:
          'Compare your profile against a target job description, review weak bullets, save multiple versions, and export Markdown without fabricated claims.',
        to: '/resume-improvement',
      },
    ],
  },
  {
    category: 'India-First Job Discovery & Tracking',
    items: [
      {
        icon: Search,
        title: 'Multi-Filter Job Discovery',
        description:
          'Search roles across Bengaluru, Hyderabad, Pune, Mumbai, Delhi NCR, and Remote India with explainable skill-match scores.',
        to: '/discover',
      },
      {
        icon: Building2,
        title: 'Curated India Company Directory',
        description:
          'Browse Indian tech firms, startups, GCCs, and MNCs hiring in India with direct links to official career pages.',
        to: '/companies',
      },
    ],
  },
  {
    category: 'Preparation & Practice',
    items: [
      {
        icon: Map,
        title: 'Personalized Learning Roadmaps',
        description:
          'Turn missing job requirements and assessment weak topics into structured weekly tasks and hands-on portfolio projects.',
        to: '/roadmaps',
      },
      {
        icon: ClipboardCheck,
        title: 'Dynamic Skill Assessments',
        description:
          'Practice SQL, Python, Java, React, and aptitude MCQs with explanations that update your verified Skill Evidence.',
        to: '/assessments',
      },
      {
        icon: PlayCircle,
        title: 'Multi-Turn Mock Interviews',
        description:
          'Run technical, HR, behavioral, or project interviews with adaptive follow-up questions and structured rubric feedback.',
        to: '/mock-interview',
      },
      {
        icon: Bot,
        title: 'Career Companion',
        description:
          'Ask questions grounded strictly in your saved profile, assessments, roadmaps, and application funnel.',
        to: '/assistant',
      },
    ],
  },
  {
    category: 'Career Intelligence & Ecosystem',
    items: [
      {
        icon: ShieldCheck,
        title: 'Evidence-Based Role Readiness',
        description:
          'See how claimed skills, project evidence, learning completion, and assessments add up for your target role.',
        to: '/readiness',
      },
      {
        icon: BarChart3,
        title: 'Application Funnel Analytics',
        description:
          'Track Saved → Applied → Assessment → Interview → Offer conversion and record outcomes to refine your strategy.',
        to: '/career-analytics',
      },
      {
        icon: Globe,
        title: 'Public Career Portfolio',
        description:
          'Publish a clean, shareable portfolio URL with granular visibility controls for each section.',
        to: '/portfolio',
      },
      {
        icon: Users,
        title: 'Mentors, Institutions & Employers',
        description:
          'Connect with verified mentors, join campus placement cohorts, and manage employer applications with explicit consent.',
        to: '/mentors',
      },
    ],
  },
];

export function PublicFeaturesPage() {
  const { user } = useAuth();

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <PublicNavbar />

      <main className="flex-1 mx-auto w-full max-w-6xl px-4 py-12 sm:px-6">
        <div className="max-w-3xl">
          <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
            Platform Walkthrough
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
            Careerly Features & Modules
          </h1>
          <p className="mt-3 text-base text-slate-600">
            Every module in Careerly shares a unified Career Snapshot so your resume, assessments,
            roadmaps, and job applications stay aligned. Clicking any module opens it in your
            workspace (or prompts you to sign in if you are browsing as a guest).
          </p>
        </div>

        <div className="mt-10 space-y-12">
          {FEATURE_GROUPS.map((group) => (
            <section key={group.category}>
              <h2 className="text-lg font-bold text-slate-900 border-b border-slate-200 pb-2">
                {group.category}
              </h2>
              <div className="mt-5 grid gap-5 sm:grid-cols-2">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.title}
                      className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
                    >
                      <div>
                        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                          <Icon className="h-5 w-5" />
                        </div>
                        <h3 className="mt-4 text-base font-semibold text-slate-900">{item.title}</h3>
                        <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                          {item.description}
                        </p>
                      </div>
                      <Link
                        to={item.to}
                        className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-600 hover:text-indigo-700"
                      >
                        <span>{user ? 'Open in Workspace' : 'Sign in to Use Module'}</span>
                        <ArrowRight className="h-4 w-4" />
                      </Link>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      </main>

      <PublicFooter />
    </div>
  );
}
