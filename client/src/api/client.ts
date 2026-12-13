import type {
  AssessmentAttempt,
  AssessmentCategory,
  AssessmentQuestion,
  AssistantMessage,
  CareerProfileData,
  CompanyIntel,
  DashboardData,
  DifficultyLevel,
  DiscoveredJob,
  InterviewCategory,
  InterviewPracticeEntry,
  InterviewQuestion,
  JobAlert,
  JobAlertNotification,
  JobPreferences,
  JobStatus,
  LearningRoadmap,
  MockInterviewSession,
  ResumeMetadata,
  ResumeVersion,
  SkillProficiency,
  StoredCareerProfile,
  SuggestionStatus,
  TargetJob,
  User,
  CareerSnapshot,
  ConsolidatedSkillOverview,
  SkillEvidenceRecord,
} from '../types';

export class ApiError extends Error {
  status: number;
  stage?: string;
  constructor(message: string, status: number, stage?: string) {
    super(message);
    this.status = status;
    this.stage = stage;
  }
}

const API_BASE = ((import.meta.env.VITE_API_BASE_URL as string | undefined) || '/api').replace(/\/$/, '');

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const isFormData = options.body instanceof FormData;
  const headers: Record<string, string> = isFormData
    ? {}
    : { 'Content-Type': 'application/json' };

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    credentials: 'include',
    headers: {
      ...headers,
      ...(options.headers as Record<string, string> | undefined),
    },
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(
      data?.error || 'Something went wrong. Please try again.',
      res.status,
      data?.stage
    );
  }
  return data as T;
}

export const api = {
  auth: {
    me: () => request<{ user: User }>('/auth/me'),
    register: (payload: {
      fullName: string;
      email: string;
      password: string;
      confirmPassword: string;
      termsAccepted: boolean;
    }) => request<{ user: User }>('/auth/register', { method: 'POST', body: JSON.stringify(payload) }),
    login: (payload: { email: string; password: string; rememberMe: boolean }) =>
      request<{ user: User }>('/auth/login', { method: 'POST', body: JSON.stringify(payload) }),
    logout: () => request<{ ok: boolean }>('/auth/logout', { method: 'POST' }),
    updateAccount: (fullName: string) =>
      request<{ user: User }>('/auth/account', {
        method: 'PATCH',
        body: JSON.stringify({ fullName }),
      }),
    deleteAccount: (password: string) =>
      request<{ ok: boolean }>('/auth/account', {
        method: 'DELETE',
        body: JSON.stringify({ password }),
      }),
  },

  dashboard: {
    get: () => request<DashboardData>('/dashboard'),
  },

  resume: {
    get: () =>
      request<{
        resume: ResumeMetadata | null;
        extractedProfile: CareerProfileData | null;
        warnings: string[];
      }>('/resume'),
    upload: (file: File) => {
      const formData = new FormData();
      formData.append('resume', file);
      return request<{
        resume: ResumeMetadata;
        extractedProfile: CareerProfileData;
        warnings: string[];
      }>('/resume/upload', {
        method: 'POST',
        body: formData,
      });
    },
    remove: () => request<{ removed: boolean }>('/resume', { method: 'DELETE' }),
  },

  profile: {
    get: () => request<{ profile: StoredCareerProfile }>('/profile'),
    save: (profile: CareerProfileData, markResumeSaved = false) =>
      request<{ profile: StoredCareerProfile }>('/profile', {
        method: 'PUT',
        body: JSON.stringify({ profile, markResumeSaved }),
      }),
  },

  jobs: {
    list: () => request<{ jobs: TargetJob[] }>('/jobs'),
    create: (payload: { title: string; company?: string; location?: string; description: string }) =>
      request<{ job: TargetJob }>('/jobs', { method: 'POST', body: JSON.stringify(payload) }),
    updateStatus: (id: string, status: JobStatus) =>
      request<{ job: TargetJob }>(`/jobs/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }),
    remove: (id: string) => request<{ ok: boolean }>(`/jobs/${id}`, { method: 'DELETE' }),
  },

  resumeImprovement: {
    list: () => request<{ versions: ResumeVersion[] }>('/resume-improvement'),
    create: (payload: { targetJobId?: string | null; versionName?: string }) =>
      request<{ version: ResumeVersion }>('/resume-improvement', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    actOnSuggestion: (
      versionId: string,
      suggestionId: string,
      status: SuggestionStatus,
      editedText?: string
    ) =>
      request<{ version: ResumeVersion }>(
        `/resume-improvement/${versionId}/suggestions/${suggestionId}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status, editedText }),
        }
      ),
    exportMarkdown: (versionId: string) =>
      request<{ markdown: string; filename: string }>(`/resume-improvement/${versionId}/export`),
    remove: (versionId: string) =>
      request<{ ok: boolean }>(`/resume-improvement/${versionId}`, { method: 'DELETE' }),
  },

  roadmaps: {
    list: () => request<{ roadmaps: LearningRoadmap[] }>('/roadmaps'),
    create: (payload: {
      targetJobId?: string | null;
      title?: string;
      customSkills?: string[];
      targetDate?: string;
      hoursPerWeek?: number;
      includeAssessmentWeaknesses?: boolean;
    }) => request<{ roadmap: LearningRoadmap }>('/roadmaps', { method: 'POST', body: JSON.stringify(payload) }),
    toggleTask: (roadmapId: string, taskId: string, completed: boolean) =>
      request<{ roadmap: LearningRoadmap }>(`/roadmaps/${roadmapId}/tasks/${taskId}`, {
        method: 'PATCH',
        body: JSON.stringify({ completed }),
      }),
    updateProficiency: (roadmapId: string, skill: string, proficiency: SkillProficiency) =>
      request<{ roadmap: LearningRoadmap }>(`/roadmaps/${roadmapId}/proficiency`, {
        method: 'PATCH',
        body: JSON.stringify({ skill, proficiency }),
      }),
    updateTargetDate: (roadmapId: string, targetDate: string) =>
      request<{ roadmap: LearningRoadmap }>(`/roadmaps/${roadmapId}/target-date`, {
        method: 'PATCH',
        body: JSON.stringify({ targetDate }),
      }),
    remove: (roadmapId: string) =>
      request<{ ok: boolean }>(`/roadmaps/${roadmapId}`, { method: 'DELETE' }),
  },

  interviews: {
    listQuestions: (bookmarkedOnly = false) =>
      request<{ questions: InterviewQuestion[]; history: InterviewPracticeEntry[] }>(
        `/interviews/questions?bookmarked=${bookmarkedOnly}`
      ),
    generateQuestions: (payload: {
      targetJobId?: string | null;
      category: InterviewCategory;
      difficulty: DifficultyLevel;
      count?: number;
    }) =>
      request<{ questions: InterviewQuestion[] }>('/interviews/questions/generate', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    toggleBookmark: (id: string, bookmarked: boolean) =>
      request<{ question: InterviewQuestion }>(`/interviews/questions/${id}/bookmark`, {
        method: 'PATCH',
        body: JSON.stringify({ bookmarked }),
      }),
    evaluateAnswer: (id: string, answer: string) =>
      request<{ entry: InterviewPracticeEntry }>(`/interviews/questions/${id}/evaluate`, {
        method: 'POST',
        body: JSON.stringify({ answer }),
      }),
    listMockSessions: () => request<{ sessions: MockInterviewSession[] }>('/interviews/mock'),
    startMock: (payload: {
      targetJobId?: string | null;
      roleTitle?: string;
      categories: InterviewCategory[];
      timeLimitMinutes?: number | null;
    }) =>
      request<{ session: MockInterviewSession }>('/interviews/mock', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    answerMockTurn: (
      sessionId: string,
      answer: string,
      voiceOptions?: { isVoiceMode?: boolean; durationSeconds?: number }
    ) =>
      request<{ session: MockInterviewSession }>(`/interviews/mock/${sessionId}/answer`, {
        method: 'POST',
        body: JSON.stringify({ answer, ...voiceOptions }),
      }),
    finishMock: (sessionId: string) =>
      request<{ session: MockInterviewSession }>(`/interviews/mock/${sessionId}/finish`, {
        method: 'POST',
      }),
  },

  assessments: {
    meta: () =>
      request<{
        categories: Array<{ key: AssessmentCategory; label: string; questionCount: number }>;
        attempts: AssessmentAttempt[];
        bookmarks: AssessmentQuestion[];
      }>('/assessments/meta'),
    getQuestions: (category: AssessmentCategory, difficulty: DifficultyLevel | 'mixed', limit = 5) =>
      request<{
        questions: Array<AssessmentQuestion & { source?: 'ai_generated' | 'verified_bank' }>;
        source?: 'ai_generated' | 'verified_bank';
        notice?: string;
      }>(`/assessments/questions?category=${category}&difficulty=${difficulty}&limit=${limit}`),
    submit: (payload: {
      category: AssessmentCategory;
      difficulty: DifficultyLevel | 'mixed';
      questionIds: string[];
      questions?: AssessmentQuestion[];
      answers: number[];
      timeTakenSeconds: number;
    }) =>
      request<{ attempt: AssessmentAttempt }>('/assessments/submit', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    toggleBookmark: (questionId: string, bookmarked: boolean) =>
      request<{ ok: boolean }>('/assessments/bookmark', {
        method: 'POST',
        body: JSON.stringify({ questionId, bookmarked }),
      }),
  },

  prep: {
    dashboard: () => request<any>('/prep/dashboard'),
    assistantMessages: () => request<{ messages: AssistantMessage[] }>('/prep/assistant'),
    askAssistant: (prompt: string) =>
      request<{ messages: AssistantMessage[] }>('/prep/assistant', {
        method: 'POST',
        body: JSON.stringify({ prompt }),
      }),
    clearAssistant: () => request<{ ok: boolean }>('/prep/assistant', { method: 'DELETE' }),
  },

  discovery: {
    providers: () =>
      request<{
        providers: Array<{
          id: string;
          name: string;
          enabled: boolean;
          requiresApiKey: boolean;
          configured: boolean;
          coverageNote: string;
          lastSuccessAt: string | null;
          lastResultCount: number;
          lastError: string | null;
          rateLimitState: string;
        }>;
        externalSearchPlatforms: string[];
      }>('/discovery/providers'),
    liveSearch: (params: { query?: string; location?: string; employmentType?: string; page?: number }) => {
      const sp = new URLSearchParams();
      if (params.query) sp.set('query', params.query);
      if (params.location) sp.set('location', params.location);
      if (params.employmentType) sp.set('employmentType', params.employmentType);
      if (params.page) sp.set('page', String(params.page));
      return request<{
        jobs: Array<{
          id: string;
          provider: string;
          providerLabel: string;
          title: string;
          company: string;
          location: string;
          country: string;
          workplaceType: string;
          employmentType: string | null;
          salaryDisplay: string | null;
          experience: string | null;
          postedAt: string | null;
          sourceUrl: string;
          applicationUrl: string;
          excerpt: string;
        }>;
        total: number;
        duplicatesRemoved: number;
        providers: Array<{
          id: string;
          name: string;
          lastResultCount: number;
          lastError: string | null;
        }>;
        externalSearchLinks: Array<{ platform: string; url: string; label: string }>;
        cached: boolean;
        retrievedAt: string;
      }>(`/discovery/live-search?${sp.toString()}`);
    },
    sync: (query?: string, location?: string) =>
      request<{
        syncedCount: number;
        indiaCount: number;
        duplicatesRemoved: number;
        sourcesChecked: string[];
        skippedOptional: string[];
        errors: string[];
        alertsTriggered: number;
      }>('/discovery/sync', { method: 'POST', body: JSON.stringify({ query, location }) }),
    importJob: (payload: {
      title: string;
      company: string;
      location: string;
      sourceName: string;
      sourceUrl: string;
      applyUrl: string;
      description: string;
      workArrangement?: string;
      employmentType?: string;
      experienceLevel?: string;
      salaryDisplay?: string;
    }) => request<{ job: DiscoveredJob }>('/discovery/import', { method: 'POST', body: JSON.stringify(payload) }),
    search: (params: Record<string, string | number | boolean | undefined>) => {
      const sp = new URLSearchParams();
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== '' && v !== false) sp.set(k, String(v));
      });
      return request<{
        jobs: DiscoveredJob[];
        total: number;
        page: number;
        limit: number;
        normalizedLocation?: string;
        alternatives?: string[];
        emptyMessage?: string;
      }>(`/discovery/search?${sp.toString()}`);
    },
    recommendations: () =>
      request<{
        strongMatches: DiscoveredJob[];
        goodOpportunities: DiscoveredJob[];
        stretchOpportunities: DiscoveredJob[];
        requiresPreparation: DiscoveredJob[];
        recentlyPosted: DiscoveredJob[];
        allRanked: DiscoveredJob[];
      }>('/discovery/recommendations'),
    getJob: (id: string) => request<{ job: DiscoveredJob }>(`/discovery/jobs/${id}`),
    saveJob: (
      id: string,
      payload: { status?: JobStatus; notes?: string; followUpDate?: string; resumeVersionId?: string | null } = {}
    ) => request<{ job: TargetJob }>(`/discovery/jobs/${id}/save`, { method: 'POST', body: JSON.stringify(payload) }),
    reportJob: (id: string, reason: string) =>
      request<{ job: DiscoveredJob }>(`/discovery/jobs/${id}/report`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      }),
    compare: (jobIds: string[]) =>
      request<{
        jobs: DiscoveredJob[];
        summary: {
          mostAlignedJobId: string;
          mostAlignedLabel: string;
          goalAlignedJobId: string;
          goalAlignedLabel: string;
          mostPrepJobId: string;
          mostPrepLabel: string;
          tradeoffs: string[];
        };
      }>('/discovery/compare', { method: 'POST', body: JSON.stringify({ jobIds }) }),
    getPreferences: () => request<{ preferences: JobPreferences }>('/discovery/preferences'),
    savePreferences: (prefs: Omit<JobPreferences, 'userId' | 'updatedAt'>) =>
      request<{ preferences: JobPreferences }>('/discovery/preferences', {
        method: 'PUT',
        body: JSON.stringify(prefs),
      }),
    alerts: () =>
      request<{ alerts: JobAlert[]; notifications: JobAlertNotification[] }>('/discovery/alerts'),
    createAlert: (payload: {
      name: string;
      criteria: JobAlert['criteria'];
      frequency: 'instant' | 'daily' | 'weekly';
      inAppEnabled?: boolean;
      emailEnabled?: boolean;
    }) => request<{ alert: JobAlert }>('/discovery/alerts', { method: 'POST', body: JSON.stringify(payload) }),
    toggleAlert: (id: string, isActive: boolean) =>
      request<{ alert: JobAlert }>(`/discovery/alerts/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive }),
      }),
    deleteAlert: (id: string) => request<{ ok: boolean }>(`/discovery/alerts/${id}`, { method: 'DELETE' }),
    markNotificationRead: (id: string) =>
      request<{ ok: boolean }>(`/discovery/alerts/notifications/${id}/read`, { method: 'POST' }),
    companies: (params?: {
      origin?: string;
      category?: string;
      location?: string;
      search?: string;
      hiringOnly?: boolean;
    }) => {
      const sp = new URLSearchParams();
      if (params) {
        Object.entries(params).forEach(([k, v]) => {
          if (v !== undefined && v !== '' && v !== false) sp.set(k, String(v));
        });
      }
      const qs = sp.toString();
      return request<{ companies: CompanyIntel[] }>(`/discovery/companies${qs ? `?${qs}` : ''}`);
    },
    analytics: () => request<any>('/discovery/analytics'),
  },

  intelligence: {
    snapshot: () => request<{ snapshot: CareerSnapshot }>('/intelligence/snapshot'),
    refreshSnapshot: () =>
      request<{ snapshot: CareerSnapshot }>('/intelligence/snapshot/refresh', { method: 'POST' }),
    skills: () =>
      request<{
        skills: ConsolidatedSkillOverview[];
        evidence: SkillEvidenceRecord[];
        summary: CareerSnapshot['evidenceSummary'];
        freshnessStatus: 'fresh' | 'stale';
        generatedAt: string;
      }>('/intelligence/skills'),
    analytics: (period = '30d', startDate?: string, endDate?: string) => {
      const sp = new URLSearchParams({ period });
      if (startDate) sp.set('startDate', startDate);
      if (endDate) sp.set('endDate', endDate);
      return request<any>(`/intelligence/analytics?${sp.toString()}`);
    },
    recordOutcome: (payload: {
      targetJobId: string;
      outcome: 'assessment' | 'interview' | 'offer_received' | 'rejected' | 'withdrawn';
      rejectionReason?: string;
      interviewFeedback?: string;
      responseDays?: number | null;
    }) => request<any>('/intelligence/outcomes', { method: 'POST', body: JSON.stringify(payload) }),
    readiness: (role: string) =>
      request<{ readiness: any; availableRoles: string[] }>(
        `/intelligence/readiness?role=${encodeURIComponent(role)}`
      ),
    nextActions: () => request<{ actions: any[] }>('/intelligence/next-actions'),
    setActionState: (key: string, status: 'completed' | 'dismissed') =>
      request<{ actions: any[] }>(`/intelligence/next-actions/${encodeURIComponent(key)}/state`, {
        method: 'POST',
        body: JSON.stringify({ status }),
      }),
    evolveRoadmap: (roadmapId: string, newTargetRole: string) =>
      request<{ roadmap: any }>(`/intelligence/roadmaps/${roadmapId}/evolve`, {
        method: 'POST',
        body: JSON.stringify({ newTargetRole }),
      }),
    goals: () => request<{ goals: any[] }>('/intelligence/goals'),
    createGoal: (payload: {
      title: string;
      targetRole?: string;
      targetDate?: string;
      milestones?: string[];
    }) => request<{ goal: any }>('/intelligence/goals', { method: 'POST', body: JSON.stringify(payload) }),
    toggleMilestone: (goalId: string, milestoneId: string, completed: boolean) =>
      request<{ goal: any }>(`/intelligence/goals/${goalId}/milestones/${milestoneId}`, {
        method: 'PATCH',
        body: JSON.stringify({ completed }),
      }),
    deleteGoal: (goalId: string) =>
      request<{ ok: boolean }>(`/intelligence/goals/${goalId}`, { method: 'DELETE' }),
    report: (period = '30d', startDate?: string, endDate?: string) => {
      const sp = new URLSearchParams({ period });
      if (startDate) sp.set('startDate', startDate);
      if (endDate) sp.set('endDate', endDate);
      return request<{ markdown: string; filename: string; summary: any }>(
        `/intelligence/report?${sp.toString()}`
      );
    },
    getPrivacy: () => request<{ privacy: any }>('/intelligence/privacy'),
    updatePrivacy: (payload: { includeInTrends: boolean; defaultPeriod: string }) =>
      request<{ privacy: any }>('/intelligence/privacy', {
        method: 'PUT',
        body: JSON.stringify(payload),
      }),
  },

  ecosystem: {
    getPortfolio: () => request<{ portfolio: any }>('/ecosystem/portfolio'),
    updatePortfolio: (payload: any) =>
      request<{ portfolio: any }>('/ecosystem/portfolio', {
        method: 'PUT',
        body: JSON.stringify(payload),
      }),
    getPublicPortfolio: (slug: string) =>
      request<{ portfolio: any }>(`/ecosystem/portfolio/public/${encodeURIComponent(slug)}`),
    learningResources: () => request<{ resources: any[] }>('/ecosystem/learning-resources'),
    youtubeTutorials: (topic: string) =>
      request<{
        configured: boolean;
        videos: Array<{ id: string; title: string; channel: string; url: string; publishedAt: string }>;
        notice?: string;
      }>(`/ecosystem/learning-resources/youtube?topic=${encodeURIComponent(topic)}`),
    toggleLearningResource: (id: string, completed: boolean, evidenceNote = '') =>
      request<{ resources: any[] }>(`/ecosystem/learning-resources/${id}/toggle`, {
        method: 'POST',
        body: JSON.stringify({ completed, evidenceNote }),
      }),
    transitions: () => request<{ plans: any[] }>('/ecosystem/transitions'),
    createTransition: (payload: { transitionType: string; currentRole: string; targetRole: string }) =>
      request<{ plan: any }>('/ecosystem/transitions', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    deleteTransition: (id: string) =>
      request<{ ok: boolean }>(`/ecosystem/transitions/${id}`, { method: 'DELETE' }),
    mentors: (filters?: { industry?: string; expertise?: string; language?: string }) => {
      const sp = new URLSearchParams();
      if (filters?.industry) sp.set('industry', filters.industry);
      if (filters?.expertise) sp.set('expertise', filters.expertise);
      if (filters?.language) sp.set('language', filters.language);
      return request<{ mentors: any[]; sessions: any[] }>(`/ecosystem/mentors?${sp.toString()}`);
    },
    registerMentor: (payload: any) =>
      request<{ mentor: any }>('/ecosystem/mentors', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    requestSession: (payload: {
      mentorId: string;
      topic: string;
      scheduledAt: string;
      questions?: string;
    }) =>
      request<{ session: any }>('/ecosystem/mentors/sessions', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    updateSession: (id: string, payload: any) =>
      request<{ session: any }>(`/ecosystem/mentors/sessions/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    reportMentor: (id: string, reason: string) =>
      request<{ ok: boolean }>(`/ecosystem/mentors/${id}/report`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      }),
    institutions: () => request<{ institutions: any[] }>('/ecosystem/institutions'),
    createInstitution: (payload: { name: string; city: string; departments: string[] }) =>
      request<{ institution: any }>('/ecosystem/institutions', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    joinInstitution: (payload: {
      inviteCode: string;
      department: string;
      shareProfileConsent: boolean;
    }) =>
      request<{ institution: any }>('/ecosystem/institutions/join', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    getInstitution: (id: string) => request<{ institution: any }>(`/ecosystem/institutions/${id}`),
    postInstitutionOpportunity: (id: string, payload: any) =>
      request<{ institution: any }>(`/ecosystem/institutions/${id}/opportunities`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    employerJobs: () => request<{ jobs: any[] }>('/ecosystem/employer/jobs'),
    registerEmployer: (payload: any) =>
      request<{ employer: any }>('/ecosystem/employer/profile', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    postEmployerJob: (payload: any) =>
      request<{ job: any }>('/ecosystem/employer/jobs', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    applyEmployerJob: (id: string) =>
      request<{ application: any }>(`/ecosystem/employer/jobs/${id}/apply`, { method: 'POST' }),
    discoverCandidates: (skill?: string) =>
      request<{ candidates: any[] }>(
        `/ecosystem/employer/candidates${skill ? `?skill=${encodeURIComponent(skill)}` : ''}`
      ),
    getSettings: () => request<{ settings: any; auditLogs: any[] }>('/ecosystem/settings'),
    updateSettings: (payload: any) =>
      request<{ settings: any }>('/ecosystem/settings', {
        method: 'PUT',
        body: JSON.stringify(payload),
      }),
  },
};
