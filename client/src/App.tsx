import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { AppLayout } from './components/AppLayout';
import { LoadingSkeleton } from './components/ui/StateBanner';

// Keep public & auth entry routes eagerly loaded for instant first paint; lazy-load workspace routes
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';

const PublicFeaturesPage = lazy(() =>
  import('./pages/PublicFeaturesPage').then((m) => ({ default: m.PublicFeaturesPage }))
);
const HowItWorksPage = lazy(() =>
  import('./pages/HowItWorksPage').then((m) => ({ default: m.HowItWorksPage }))
);
const NotFoundPage = lazy(() =>
  import('./pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage }))
);

const DashboardPage = lazy(() =>
  import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage }))
);
const ResumePage = lazy(() =>
  import('./pages/ResumePage').then((m) => ({ default: m.ResumePage }))
);
const ProfilePage = lazy(() =>
  import('./pages/ProfilePage').then((m) => ({ default: m.ProfilePage }))
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);
const JobsPage = lazy(() =>
  import('./pages/JobsPage').then((m) => ({ default: m.JobsPage }))
);
const ResumeImprovementPage = lazy(() =>
  import('./pages/ResumeImprovementPage').then((m) => ({ default: m.ResumeImprovementPage }))
);
const RoadmapsPage = lazy(() =>
  import('./pages/RoadmapsPage').then((m) => ({ default: m.RoadmapsPage }))
);
const InterviewPrepPage = lazy(() =>
  import('./pages/InterviewPrepPage').then((m) => ({ default: m.InterviewPrepPage }))
);
const MockInterviewPage = lazy(() =>
  import('./pages/MockInterviewPage').then((m) => ({ default: m.MockInterviewPage }))
);
const AssessmentsPage = lazy(() =>
  import('./pages/AssessmentsPage').then((m) => ({ default: m.AssessmentsPage }))
);
const PrepDashboardPage = lazy(() =>
  import('./pages/PrepDashboardPage').then((m) => ({ default: m.PrepDashboardPage }))
);
const AssistantPage = lazy(() =>
  import('./pages/AssistantPage').then((m) => ({ default: m.AssistantPage }))
);
const DiscoverJobsPage = lazy(() =>
  import('./pages/DiscoverJobsPage').then((m) => ({ default: m.DiscoverJobsPage }))
);
const RecommendationsPage = lazy(() =>
  import('./pages/RecommendationsPage').then((m) => ({ default: m.RecommendationsPage }))
);
const JobDetailPage = lazy(() =>
  import('./pages/JobDetailPage').then((m) => ({ default: m.JobDetailPage }))
);
const JobComparePage = lazy(() =>
  import('./pages/JobComparePage').then((m) => ({ default: m.JobComparePage }))
);
const JobAlertsPage = lazy(() =>
  import('./pages/JobAlertsPage').then((m) => ({ default: m.JobAlertsPage }))
);
const CompaniesPage = lazy(() =>
  import('./pages/CompaniesPage').then((m) => ({ default: m.CompaniesPage }))
);
const DiscoveryAnalyticsPage = lazy(() =>
  import('./pages/DiscoveryAnalyticsPage').then((m) => ({ default: m.DiscoveryAnalyticsPage }))
);
const CareerAnalyticsPage = lazy(() =>
  import('./pages/CareerAnalyticsPage').then((m) => ({ default: m.CareerAnalyticsPage }))
);
const ReadinessAndActionsPage = lazy(() =>
  import('./pages/ReadinessAndActionsPage').then((m) => ({ default: m.ReadinessAndActionsPage }))
);
const GoalsAndReportsPage = lazy(() =>
  import('./pages/GoalsAndReportsPage').then((m) => ({ default: m.GoalsAndReportsPage }))
);
const PortfolioPage = lazy(() =>
  import('./pages/PortfolioPage').then((m) => ({ default: m.PortfolioPage }))
);
const PublicPortfolioPage = lazy(() =>
  import('./pages/PublicPortfolioPage').then((m) => ({ default: m.PublicPortfolioPage }))
);
const LearningAndTransitionPage = lazy(() =>
  import('./pages/LearningAndTransitionPage').then((m) => ({ default: m.LearningAndTransitionPage }))
);
const MentorsPage = lazy(() =>
  import('./pages/MentorsPage').then((m) => ({ default: m.MentorsPage }))
);
const EcosystemHubPage = lazy(() =>
  import('./pages/EcosystemHubPage').then((m) => ({ default: m.EcosystemHubPage }))
);

function RouteFallback() {
  return (
    <div className="p-2">
      <LoadingSkeleton rows={3} />
    </div>
  );
}

function sanitizeInternalNext(raw: string | null | undefined): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) return '/dashboard';
  if (raw === '/login' || raw === '/register') return '/dashboard';
  return raw;
}

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-sm text-slate-500">
        Loading Careerly...
      </div>
    );
  }
  if (!user) {
    const requestedPath = `${location.pathname}${location.search}`;
    const nextParam = encodeURIComponent(requestedPath);
    return (
      <Navigate
        to={`/login?next=${nextParam}`}
        replace
        state={{
          from: requestedPath,
          reason: 'Please sign in or create a free account to access this Careerly workspace feature.',
        }}
      />
    );
  }
  return <>{children}</>;
}

function RedirectIfAuth({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-sm text-slate-500">
        Loading Careerly...
      </div>
    );
  }
  if (user) {
    const params = new URLSearchParams(location.search);
    const fromState = (location.state as { from?: string } | null)?.from;
    const target = sanitizeInternalNext(fromState || params.get('next'));
    return <Navigate to={target} replace />;
  }
  return <>{children}</>;
}

export function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <BrowserRouter>
          <Suspense fallback={<RouteFallback />}>
            <Routes>
              {/* Public homepage & informational walkthrough */}
              <Route path="/" element={<LandingPage />} />
              <Route path="/features" element={<PublicFeaturesPage />} />
              <Route path="/how-it-works" element={<HowItWorksPage />} />
              <Route path="/p/:slug" element={<PublicPortfolioPage />} />

              <Route
                path="/login"
                element={
                  <RedirectIfAuth>
                    <LoginPage />
                  </RedirectIfAuth>
                }
              />
              <Route
                path="/register"
                element={
                  <RedirectIfAuth>
                    <RegisterPage />
                  </RedirectIfAuth>
                }
              />

              <Route
                element={
                  <RequireAuth>
                    <AppLayout />
                  </RequireAuth>
                }
              >
                <Route path="/dashboard" element={<DashboardPage />} />
                <Route path="/prep-dashboard" element={<PrepDashboardPage />} />
                <Route path="/discover" element={<DiscoverJobsPage />} />
                <Route path="/discover/:id" element={<JobDetailPage />} />
                <Route path="/recommendations" element={<RecommendationsPage />} />
                <Route path="/compare" element={<JobComparePage />} />
                <Route path="/alerts" element={<JobAlertsPage />} />
                <Route path="/companies" element={<CompaniesPage />} />
                <Route path="/discovery-analytics" element={<DiscoveryAnalyticsPage />} />
                <Route path="/career-analytics" element={<CareerAnalyticsPage />} />
                <Route path="/readiness" element={<ReadinessAndActionsPage />} />
                <Route path="/goals" element={<GoalsAndReportsPage />} />
                <Route path="/portfolio" element={<PortfolioPage />} />
                <Route path="/learning-resources" element={<LearningAndTransitionPage />} />
                <Route path="/mentors" element={<MentorsPage />} />
                <Route path="/ecosystem" element={<EcosystemHubPage />} />
                <Route path="/jobs" element={<JobsPage />} />
                <Route path="/profile" element={<ProfilePage />} />
                <Route path="/resume" element={<ResumePage />} />
                <Route path="/resume-improvement" element={<ResumeImprovementPage />} />
                <Route path="/roadmaps" element={<RoadmapsPage />} />
                <Route path="/interview-prep" element={<InterviewPrepPage />} />
                <Route path="/mock-interview" element={<MockInterviewPage />} />
                <Route path="/assessments" element={<AssessmentsPage />} />
                <Route path="/assistant" element={<AssistantPage />} />
                <Route path="/settings" element={<SettingsPage />} />
              </Route>

              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </AuthProvider>
    </ToastProvider>
  );
}

export default App;
