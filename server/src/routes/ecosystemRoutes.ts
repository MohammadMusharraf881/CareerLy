import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthenticatedRequest } from '../middleware/authMiddleware.js';
import {
  createTransitionPlan,
  deleteTransitionPlan,
  getPortfolioSettings,
  getPublicPortfolioBySlug,
  listLearningResourcesWithProgress,
  listTransitionPlans,
  searchYouTubeLearningResources,
  toggleLearningResourceProgress,
  updatePortfolioSettings,
} from '../services/portfolioAndTransitionService.js';
import {
  applyToEmployerJob,
  createEmployerJob,
  createInstitution,
  createInstitutionOpportunity,
  discoverConsentedCandidates,
  getEcosystemSettings,
  getInstitutionForUser,
  joinInstitutionByCode,
  listAuditLogs,
  listEmployerJobs,
  listMentoringSessions,
  listMentors,
  listUserInstitutions,
  registerEmployerProfile,
  registerMentorProfile,
  reportMentor,
  requestMentoringSession,
  updateEcosystemSettings,
  updateMentoringSession,
} from '../services/ecosystemNetworkService.js';

export const ecosystemRouter = Router();

// Public Portfolio Route (No auth required, strictly respects is_public = 1 and visibility settings)
ecosystemRouter.get('/portfolio/public/:slug', (req, res) => {
  const portfolio = getPublicPortfolioBySlug(String(req.params.slug));
  if (!portfolio) {
    res.status(404).json({ error: 'Public portfolio not found or sharing is disabled.' });
    return;
  }
  res.json({ portfolio });
});

ecosystemRouter.use(requireAuth);

// Career Portfolio Settings
ecosystemRouter.get('/portfolio', (req: AuthenticatedRequest, res) => {
  res.json({ portfolio: getPortfolioSettings(req.user!.id) });
});

ecosystemRouter.put('/portfolio', (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    slug: z.string().min(2).max(80).optional(),
    headline: z.string().max(240).optional(),
    isPublic: z.boolean().optional(),
    visibility: z
      .object({
        showSummary: z.boolean().optional(),
        showExperience: z.boolean().optional(),
        showProjects: z.boolean().optional(),
        showSkills: z.boolean().optional(),
        showEducation: z.boolean().optional(),
        showCertifications: z.boolean().optional(),
        showAchievements: z.boolean().optional(),
      })
      .optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid portfolio settings.' });
    return;
  }
  try {
    const updated = updatePortfolioSettings(req.user!.id, parsed.data);
    res.json({ portfolio: updated });
  } catch {
    res.status(400).json({ error: 'Slug may already be in use or invalid.' });
  }
});

// External Learning Resources
ecosystemRouter.get('/learning-resources', (req: AuthenticatedRequest, res) => {
  res.json({ resources: listLearningResourcesWithProgress(req.user!.id) });
});

ecosystemRouter.get('/learning-resources/youtube', async (req: AuthenticatedRequest, res) => {
  const topic = typeof req.query.topic === 'string' && req.query.topic.trim() ? req.query.topic.trim() : 'SQL';
  const result = await searchYouTubeLearningResources(topic);
  res.json(result);
});

ecosystemRouter.post('/learning-resources/:id/toggle', (req: AuthenticatedRequest, res) => {
  const resources = toggleLearningResourceProgress(
    req.user!.id,
    String(req.params.id),
    Boolean(req.body?.completed),
    typeof req.body?.evidenceNote === 'string' ? req.body.evidenceNote : ''
  );
  if (!resources) {
    res.status(404).json({ error: 'Learning resource not found.' });
    return;
  }
  res.json({ resources });
});

// Transition Planner
ecosystemRouter.get('/transitions', (req: AuthenticatedRequest, res) => {
  res.json({ plans: listTransitionPlans(req.user!.id) });
});

ecosystemRouter.post('/transitions', (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    transitionType: z.string().min(2),
    currentRole: z.string().min(2),
    targetRole: z.string().min(2),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please specify transition type, current role, and target role.' });
    return;
  }
  res.status(201).json({ plan: createTransitionPlan(req.user!.id, parsed.data) });
});

ecosystemRouter.delete('/transitions/:id', (req: AuthenticatedRequest, res) => {
  const deleted = deleteTransitionPlan(req.user!.id, String(req.params.id));
  if (!deleted) {
    res.status(404).json({ error: 'Transition plan not found.' });
    return;
  }
  res.json({ ok: true });
});

// Career Mentor Network
ecosystemRouter.get('/mentors', (req: AuthenticatedRequest, res) => {
  const mentors = listMentors({
    industry: typeof req.query.industry === 'string' ? req.query.industry : undefined,
    expertise: typeof req.query.expertise === 'string' ? req.query.expertise : undefined,
    language: typeof req.query.language === 'string' ? req.query.language : undefined,
  });
  const sessions = listMentoringSessions(req.user!.id);
  res.json({ mentors, sessions });
});

ecosystemRouter.post('/mentors', (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    name: z.string().min(2),
    intro: z.string().min(10),
    industry: z.string().min(2),
    currentRole: z.string().min(2),
    expertise: z.array(z.string()).min(1),
    yearsExperience: z.number().int().min(0),
    topics: z.array(z.string()).default([]),
    languages: z.array(z.string()).default(['English']),
    availability: z.string().default('Weekends'),
    pricingDisplay: z.string().optional(),
    profileUrl: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid mentor profile.' });
    return;
  }
  res.status(201).json({ mentor: registerMentorProfile(req.user!.id, parsed.data) });
});

ecosystemRouter.post('/mentors/sessions', (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    mentorId: z.string().min(1),
    topic: z.string().min(2),
    scheduledAt: z.string().min(2),
    questions: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid mentoring session request.' });
    return;
  }
  const session = requestMentoringSession(req.user!.id, parsed.data);
  if (!session) {
    res.status(404).json({ error: 'Mentor not found.' });
    return;
  }
  res.status(201).json({ session });
});

ecosystemRouter.patch('/mentors/sessions/:id', (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    status: z.enum(['requested', 'confirmed', 'completed', 'cancelled', 'rescheduled']).optional(),
    scheduledAt: z.string().max(80).optional(),
    feedbackRating: z.number().int().min(1).max(5).optional(),
    feedbackComment: z.string().max(2000).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid session update.' });
    return;
  }
  const updated = updateMentoringSession(req.user!.id, String(req.params.id), parsed.data);
  if (!updated) {
    res.status(404).json({ error: 'Session not found.' });
    return;
  }
  res.json({ session: updated });
});

ecosystemRouter.post('/mentors/:id/report', (req: AuthenticatedRequest, res) => {
  const reason = typeof req.body?.reason === 'string' ? req.body.reason : 'Reported for review';
  const ok = reportMentor(req.user!.id, String(req.params.id), reason);
  if (!ok) {
    res.status(404).json({ error: 'Mentor not found.' });
    return;
  }
  res.json({ ok: true });
});

// College & University Platform
ecosystemRouter.get('/institutions', (req: AuthenticatedRequest, res) => {
  res.json({ institutions: listUserInstitutions(req.user!.id) });
});

ecosystemRouter.post('/institutions', (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    name: z.string().min(2),
    city: z.string().default(''),
    departments: z.array(z.string()).default([]),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Institution name is required.' });
    return;
  }
  res.status(201).json({ institution: createInstitution(req.user!.id, parsed.data) });
});

ecosystemRouter.post('/institutions/join', (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    inviteCode: z.string().min(3),
    department: z.string().default('General'),
    shareProfileConsent: z.boolean().default(true),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invite code is required.' });
    return;
  }
  const inst = joinInstitutionByCode(req.user!.id, parsed.data);
  if (!inst) {
    res.status(404).json({ error: 'Invalid institution invite code.' });
    return;
  }
  res.status(201).json({ institution: inst });
});

ecosystemRouter.get('/institutions/:id', (req: AuthenticatedRequest, res) => {
  const inst = getInstitutionForUser(req.user!.id, String(req.params.id));
  if (!inst) {
    res.status(403).json({ error: 'Access denied or institution not found.' });
    return;
  }
  res.json({ institution: inst });
});

ecosystemRouter.post('/institutions/:id/opportunities', (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    title: z.string().min(2),
    company: z.string().min(2),
    eligibility: z.string().optional(),
    description: z.string().min(10),
    deadlineAt: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid opportunity details.' });
    return;
  }
  const updated = createInstitutionOpportunity(req.user!.id, String(req.params.id), parsed.data);
  if (!updated) {
    res.status(403).json({ error: 'Only placement officers can post institutional opportunities.' });
    return;
  }
  res.status(201).json({ institution: updated });
});

// Employer & Recruiter Integration
ecosystemRouter.get('/employer/jobs', (_req, res) => {
  res.json({ jobs: listEmployerJobs() });
});

ecosystemRouter.post('/employer/profile', (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    companyName: z.string().min(2),
    industry: z.string().min(2),
    careersUrl: z.string().optional(),
    description: z.string().min(10),
    contactEmail: z.string().email(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid employer profile.' });
    return;
  }
  res.status(201).json({ employer: registerEmployerProfile(req.user!.id, parsed.data) });
});

ecosystemRouter.post('/employer/jobs', (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    title: z.string().min(2),
    location: z.string().min(2),
    eligibility: z.string().optional(),
    description: z.string().min(10),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid employer job posting.' });
    return;
  }
  const job = createEmployerJob(req.user!.id, parsed.data);
  if (!job) {
    res.status(403).json({ error: 'Register an employer profile before posting jobs.' });
    return;
  }
  res.status(201).json({ job });
});

ecosystemRouter.post('/employer/jobs/:id/apply', (req: AuthenticatedRequest, res) => {
  const app = applyToEmployerJob(req.user!.id, String(req.params.id));
  if (!app) {
    res.status(404).json({ error: 'Employer job not found.' });
    return;
  }
  res.status(201).json({ application: app });
});

ecosystemRouter.get('/employer/candidates', (req: AuthenticatedRequest, res) => {
  const skill = typeof req.query.skill === 'string' ? req.query.skill : undefined;
  const candidates = discoverConsentedCandidates(req.user!.id, skill);
  if (candidates === null) {
    res.status(403).json({ error: 'Only registered employers can search consented candidates.' });
    return;
  }
  res.json({ candidates });
});

// Ecosystem Settings, Multilingual, International, Integrations, Audit Logs
ecosystemRouter.get('/settings', (req: AuthenticatedRequest, res) => {
  res.json({
    settings: getEcosystemSettings(req.user!.id),
    auditLogs: listAuditLogs(req.user!.id),
  });
});

ecosystemRouter.put('/settings', (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    preferredLanguage: z.string().max(40).optional(),
    country: z.string().max(80).optional(),
    currency: z.string().max(16).optional(),
    candidateDiscoveryConsent: z.boolean().optional(),
    integrations: z.record(z.boolean()).optional(),
    planTier: z.string().max(40).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid ecosystem settings.' });
    return;
  }
  res.json({ settings: updateEcosystemSettings(req.user!.id, parsed.data) });
});
