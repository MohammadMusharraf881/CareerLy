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
ecosystemRouter.get('/portfolio/public/:slug', async (req, res, next) => {
  try {
    const portfolio = await getPublicPortfolioBySlug(String(req.params.slug));
    if (!portfolio) {
      res.status(404).json({ error: 'Public portfolio not found or sharing is disabled.' });
      return;
    }
    res.json({ portfolio });
  } catch (err) {
    next(err);
  }
});

ecosystemRouter.use(requireAuth);

// Career Portfolio Settings
ecosystemRouter.get('/portfolio', async (req: AuthenticatedRequest, res, next) => {
  try {
    res.json({ portfolio: await getPortfolioSettings(req.user!.id) });
  } catch (err) {
    next(err);
  }
});

ecosystemRouter.put('/portfolio', async (req: AuthenticatedRequest, res) => {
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
    const updated = await updatePortfolioSettings(req.user!.id, parsed.data);
    res.json({ portfolio: updated });
  } catch {
    res.status(400).json({ error: 'Slug may already be in use or invalid.' });
  }
});

// External Learning Resources
ecosystemRouter.get('/learning-resources', async (req: AuthenticatedRequest, res, next) => {
  try {
    res.json({ resources: await listLearningResourcesWithProgress(req.user!.id) });
  } catch (err) {
    next(err);
  }
});

ecosystemRouter.get('/learning-resources/youtube', async (req: AuthenticatedRequest, res) => {
  const topic = typeof req.query.topic === 'string' && req.query.topic.trim() ? req.query.topic.trim() : 'SQL';
  const result = await searchYouTubeLearningResources(topic);
  res.json(result);
});

ecosystemRouter.post('/learning-resources/:id/toggle', async (req: AuthenticatedRequest, res, next) => {
  try {
    const resources = await toggleLearningResourceProgress(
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
  } catch (err) {
    next(err);
  }
});

// Transition Planner
ecosystemRouter.get('/transitions', async (req: AuthenticatedRequest, res, next) => {
  try {
    res.json({ plans: await listTransitionPlans(req.user!.id) });
  } catch (err) {
    next(err);
  }
});

ecosystemRouter.post('/transitions', async (req: AuthenticatedRequest, res, next) => {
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
  try {
    res.status(201).json({ plan: await createTransitionPlan(req.user!.id, parsed.data) });
  } catch (err) {
    next(err);
  }
});

ecosystemRouter.delete('/transitions/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const deleted = await deleteTransitionPlan(req.user!.id, String(req.params.id));
    if (!deleted) {
      res.status(404).json({ error: 'Transition plan not found.' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Career Mentor Network
ecosystemRouter.get('/mentors', async (req: AuthenticatedRequest, res, next) => {
  try {
    const mentors = await listMentors({
      industry: typeof req.query.industry === 'string' ? req.query.industry : undefined,
      expertise: typeof req.query.expertise === 'string' ? req.query.expertise : undefined,
      language: typeof req.query.language === 'string' ? req.query.language : undefined,
    });
    const sessions = await listMentoringSessions(req.user!.id);
    res.json({ mentors, sessions });
  } catch (err) {
    next(err);
  }
});

ecosystemRouter.post('/mentors', async (req: AuthenticatedRequest, res, next) => {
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
  try {
    res.status(201).json({ mentor: await registerMentorProfile(req.user!.id, parsed.data) });
  } catch (err) {
    next(err);
  }
});

ecosystemRouter.post('/mentors/sessions', async (req: AuthenticatedRequest, res, next) => {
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
  try {
    const session = await requestMentoringSession(req.user!.id, parsed.data);
    if (!session) {
      res.status(404).json({ error: 'Mentor not found.' });
      return;
    }
    res.status(201).json({ session });
  } catch (err) {
    next(err);
  }
});

ecosystemRouter.patch('/mentors/sessions/:id', async (req: AuthenticatedRequest, res, next) => {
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
  try {
    const updated = await updateMentoringSession(req.user!.id, String(req.params.id), parsed.data);
    if (!updated) {
      res.status(404).json({ error: 'Session not found.' });
      return;
    }
    res.json({ session: updated });
  } catch (err) {
    next(err);
  }
});

ecosystemRouter.post('/mentors/:id/report', async (req: AuthenticatedRequest, res, next) => {
  const reason = typeof req.body?.reason === 'string' ? req.body.reason : 'Reported for review';
  try {
    const ok = await reportMentor(req.user!.id, String(req.params.id), reason);
    if (!ok) {
      res.status(404).json({ error: 'Mentor not found.' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// College & University Platform
ecosystemRouter.get('/institutions', async (req: AuthenticatedRequest, res, next) => {
  try {
    res.json({ institutions: await listUserInstitutions(req.user!.id) });
  } catch (err) {
    next(err);
  }
});

ecosystemRouter.post('/institutions', async (req: AuthenticatedRequest, res, next) => {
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
  try {
    res.status(201).json({ institution: await createInstitution(req.user!.id, parsed.data) });
  } catch (err) {
    next(err);
  }
});

ecosystemRouter.post('/institutions/join', async (req: AuthenticatedRequest, res, next) => {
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
  try {
    const inst = await joinInstitutionByCode(req.user!.id, parsed.data);
    if (!inst) {
      res.status(404).json({ error: 'Invalid institution invite code.' });
      return;
    }
    res.status(201).json({ institution: inst });
  } catch (err) {
    next(err);
  }
});

ecosystemRouter.get('/institutions/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const inst = await getInstitutionForUser(req.user!.id, String(req.params.id));
    if (!inst) {
      res.status(403).json({ error: 'Access denied or institution not found.' });
      return;
    }
    res.json({ institution: inst });
  } catch (err) {
    next(err);
  }
});

ecosystemRouter.post('/institutions/:id/opportunities', async (req: AuthenticatedRequest, res, next) => {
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
  try {
    const updated = await createInstitutionOpportunity(req.user!.id, String(req.params.id), parsed.data);
    if (!updated) {
      res.status(403).json({ error: 'Only placement officers can post institutional opportunities.' });
      return;
    }
    res.status(201).json({ institution: updated });
  } catch (err) {
    next(err);
  }
});

// Employer & Recruiter Integration
ecosystemRouter.get('/employer/jobs', async (_req, res, next) => {
  try {
    res.json({ jobs: await listEmployerJobs() });
  } catch (err) {
    next(err);
  }
});

ecosystemRouter.post('/employer/profile', async (req: AuthenticatedRequest, res, next) => {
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
  try {
    res.status(201).json({ employer: await registerEmployerProfile(req.user!.id, parsed.data) });
  } catch (err) {
    next(err);
  }
});

ecosystemRouter.post('/employer/jobs', async (req: AuthenticatedRequest, res, next) => {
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
  try {
    const job = await createEmployerJob(req.user!.id, parsed.data);
    if (!job) {
      res.status(403).json({ error: 'Register an employer profile before posting jobs.' });
      return;
    }
    res.status(201).json({ job });
  } catch (err) {
    next(err);
  }
});

ecosystemRouter.post('/employer/jobs/:id/apply', async (req: AuthenticatedRequest, res, next) => {
  try {
    const app = await applyToEmployerJob(req.user!.id, String(req.params.id));
    if (!app) {
      res.status(404).json({ error: 'Employer job not found.' });
      return;
    }
    res.status(201).json({ application: app });
  } catch (err) {
    next(err);
  }
});

ecosystemRouter.get('/employer/candidates', async (req: AuthenticatedRequest, res, next) => {
  const skill = typeof req.query.skill === 'string' ? req.query.skill : undefined;
  try {
    const candidates = await discoverConsentedCandidates(req.user!.id, skill);
    if (candidates === null) {
      res.status(403).json({ error: 'Only registered employers can search consented candidates.' });
      return;
    }
    res.json({ candidates });
  } catch (err) {
    next(err);
  }
});

// Ecosystem Settings, Multilingual, International, Integrations, Audit Logs
ecosystemRouter.get('/settings', async (req: AuthenticatedRequest, res, next) => {
  try {
    res.json({
      settings: await getEcosystemSettings(req.user!.id),
      auditLogs: await listAuditLogs(req.user!.id),
    });
  } catch (err) {
    next(err);
  }
});

ecosystemRouter.put('/settings', async (req: AuthenticatedRequest, res, next) => {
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
  try {
    res.json({ settings: await updateEcosystemSettings(req.user!.id, parsed.data) });
  } catch (err) {
    next(err);
  }
});
