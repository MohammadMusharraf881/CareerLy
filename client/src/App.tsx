import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { AppLayout } from './components/AppLayout';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { DashboardPage } from './pages/DashboardPage';
import { ResumePage } from './pages/ResumePage';
import { ProfilePage } from './pages/ProfilePage';
import { SettingsPage } from './pages/SettingsPage';
import { JobsPage } from './pages/JobsPage';
import { ResumeImprovementPage } from './pages/ResumeImprovementPage';
import { RoadmapsPage } from './pages/RoadmapsPage';
import { InterviewPrepPage } from './pages/InterviewPrepPage';
import { MockInterviewPage } from './pages/MockInterviewPage';
import { AssessmentsPage } from './pages/AssessmentsPage';
import { PrepDashboardPage } from './pages/PrepDashboardPage';
import { AssistantPage } from './pages/AssistantPage';
import { DiscoverJobsPage } from './pages/DiscoverJobsPage';
import { RecommendationsPage } from './pages/RecommendationsPage';
import { JobDetailPage } from './pages/JobDetailPage';
import { JobComparePage } from './pages/JobComparePage';
import { JobAlertsPage } from './pages/JobAlertsPage';
import { CompaniesPage } from './pages/CompaniesPage';
import { DiscoveryAnalyticsPage } from './pages/DiscoveryAnalyticsPage';
import { CareerAnalyticsPage } from './pages/CareerAnalyticsPage';
import { ReadinessAndActionsPage } from './pages/ReadinessAndActionsPage';
import { GoalsAndReportsPage } from './pages/GoalsAndReportsPage';
import { PortfolioPage } from './pages/PortfolioPage';
import { PublicPortfolioPage } from './pages/PublicPortfolioPage';
import { LearningAndTransitionPage } from './pages/LearningAndTransitionPage';
import { MentorsPage } from './pages/MentorsPage';
import { EcosystemHubPage } from './pages/EcosystemHubPage';

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-sm text-slate-500">
        Loading Careerly...
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}

function RedirectIfAuth({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-sm text-slate-500">
        Loading Careerly...
      </div>
    );
  }
  if (user) {
    return <Navigate to="/dashboard" replace />;
  }
  return <>{children}</>;
}

export function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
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

            <Route path="/p/:slug" element={<PublicPortfolioPage />} />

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

            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ToastProvider>
  );
}

export default App;
