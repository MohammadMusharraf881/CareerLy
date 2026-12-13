import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthenticatedRequest } from '../middleware/authMiddleware.js';
import {
  getDiscoveredJobById,
  normalizeAndUpsertJob,
  reportSuspiciousJob,
  searchDiscoveredJobs,
  syncPublicJobFeeds,
} from '../services/jobDiscoveryService.js';
import {
  attachMatchAndSavedState,
  getJobPreferences,
  getPersonalizedRecommendations,
  saveJobPreferences,
} from '../services/jobMatchingService.js';
import {
  compareJobs,
  createJobAlert,
  deleteJobAlert,
  getDiscoveryAnalytics,
  listAlertNotifications,
  listCompanies,
  listJobAlerts,
  logJobActivity,
  markAlertNotificationRead,
  runJobAlertsForUser,
  saveDiscoveredJobToTracker,
  toggleJobAlert,
} from '../services/discoveryIntelligenceService.js';
import type {
  EmploymentType,
  ExperienceRange,
  JobStatus,
  WorkArrangement,
} from '../types/index.js';
import {
  buildExternalSearchLinks,
  getAllProviderStatuses,
  searchUnifiedIndianJobs,
} from '../services/jobs/jobSearchService.js';

export const discoveryRouter = Router();
discoveryRouter.use(requireAuth);

// Provider status & live multi-provider India job search (Youth4work, Himalayas, Greenhouse, Lever)
discoveryRouter.get('/providers', (_req, res) => {
  res.json({
    providers: getAllProviderStatuses(),
    externalSearchPlatforms: ['LinkedIn Jobs', 'Naukri', 'Indeed India', 'Unstop'],
  });
});

discoveryRouter.get('/live-search', async (req: AuthenticatedRequest, res) => {
  const query = typeof req.query.query === 'string' ? req.query.query : undefined;
  const location = typeof req.query.location === 'string' ? req.query.location : 'India';
  const employmentType =
    typeof req.query.employmentType === 'string' ? req.query.employmentType : undefined;
  const page = req.query.page ? Math.max(1, Number(req.query.page)) : 1;

  try {
    const result = await searchUnifiedIndianJobs({ query, location, employmentType, page });
    res.json(result);
  } catch {
    res.json({
      jobs: [],
      total: 0,
      duplicatesRemoved: 0,
      providers: getAllProviderStatuses(),
      externalSearchLinks: buildExternalSearchLinks(query, location),
      cached: false,
      retrievedAt: new Date().toISOString(),
    });
  }
});

// Sync live job feeds (Adzuna India, Jooble India, Remotive, Arbeitnow)
discoveryRouter.post('/sync', async (req: AuthenticatedRequest, res) => {
  const query = typeof req.body?.query === 'string' ? req.body.query : undefined;
  const location = typeof req.body?.location === 'string' ? req.body.location : undefined;
  const result = await syncPublicJobFeeds(query, location);
  const alertsTriggered = await runJobAlertsForUser(req.user!.id);
  res.json({ ...result, alertsTriggered });
});

// Submit/import an official job listing from a verified source URL
discoveryRouter.post('/import', async (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    title: z.string().min(2),
    company: z.string().min(1),
    location: z.string().default(''),
    sourceName: z.string().min(2),
    sourceUrl: z.string().url('Please provide a valid source URL'),
    applyUrl: z.string().url('Please provide a valid application URL'),
    industry: z.string().optional(),
    workArrangement: z.enum(['remote', 'hybrid', 'onsite']).optional(),
    employmentType: z.enum(['full_time', 'part_time', 'internship', 'contract', 'freelance']).optional(),
    experienceLevel: z.enum(['internship', 'fresher', '0-1', '1-3', '3-5', '5-10', '10+']).optional(),
    salaryMinLpa: z.number().nullable().optional(),
    salaryMaxLpa: z.number().nullable().optional(),
    salaryDisplay: z.string().optional(),
    description: z.string().min(20),
    deadlineAt: z.string().nullable().optional(),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid job data.' });
    return;
  }

  const job = await normalizeAndUpsertJob({
    ...parsed.data,
    externalId: `${parsed.data.company}-${parsed.data.title}`.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    sourceType: 'company_career_page',
    publishedAt: new Date().toISOString(),
    verificationStatus: 'source_confirmed',
  });
  const [enriched] = await attachMatchAndSavedState(req.user!.id, [job]);
  res.status(201).json({ job: enriched });
});

// Multi-filter search
discoveryRouter.get('/search', async (req: AuthenticatedRequest, res) => {
  const skillsParam = typeof req.query.skills === 'string' ? req.query.skills.split(',') : undefined;
  const result = await searchDiscoveredJobs({
    query: typeof req.query.query === 'string' ? req.query.query : undefined,
    skills: skillsParam,
    company: typeof req.query.company === 'string' ? req.query.company : undefined,
    industry: typeof req.query.industry === 'string' ? req.query.industry : undefined,
    location: typeof req.query.location === 'string' ? req.query.location : undefined,
    experienceLevel: req.query.experienceLevel as ExperienceRange | undefined,
    employmentType: req.query.employmentType as EmploymentType | undefined,
    workArrangement: req.query.workArrangement as WorkArrangement | undefined,
    minSalaryLpa: req.query.minSalaryLpa ? Number(req.query.minSalaryLpa) : undefined,
    postedWithinDays: req.query.postedWithinDays ? Number(req.query.postedWithinDays) : undefined,
    education: typeof req.query.education === 'string' ? req.query.education : undefined,
    includeExpired: req.query.includeExpired === 'true',
    page: req.query.page ? Number(req.query.page) : 1,
    limit: req.query.limit ? Number(req.query.limit) : 20,
  });

  const enriched = await attachMatchAndSavedState(req.user!.id, result.jobs);
  const sortBy = req.query.sortBy === 'match' ? 'match' : 'recent';
  if (sortBy === 'match') {
    enriched.sort((a, b) => (b.match?.score ?? 0) - (a.match?.score ?? 0));
  }

  res.json({
    jobs: enriched,
    total: result.total,
    page: result.page,
    limit: result.limit,
    normalizedLocation: result.normalizedLocation,
    alternatives: result.alternatives,
    emptyMessage: result.emptyMessage,
  });
});

// Personalized recommendations
discoveryRouter.get('/recommendations', async (req: AuthenticatedRequest, res) => {
  const recs = await getPersonalizedRecommendations(req.user!.id);
  res.json(recs);
});

// Job preferences
discoveryRouter.get('/preferences', async (req: AuthenticatedRequest, res) => {
  res.json({ preferences: await getJobPreferences(req.user!.id) });
});

discoveryRouter.put('/preferences', async (req: AuthenticatedRequest, res) => {
  const prefs = await saveJobPreferences(req.user!.id, req.body);
  res.json({ preferences: prefs });
});

// Job comparison (2+ jobs)
discoveryRouter.post('/compare', async (req: AuthenticatedRequest, res) => {
  const schema = z.object({ jobIds: z.array(z.string()).min(2) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Select at least 2 jobs to compare.' });
    return;
  }
  const comparison = await compareJobs(req.user!.id, parsed.data.jobIds);
  if (!comparison) {
    res.status(404).json({ error: 'Could not find enough valid jobs to compare.' });
    return;
  }
  res.json(comparison);
});

// Job Alerts
discoveryRouter.get('/alerts', async (req: AuthenticatedRequest, res, next) => {
  try {
    res.json({
      alerts: await listJobAlerts(req.user!.id),
      notifications: await listAlertNotifications(req.user!.id),
    });
  } catch (err) {
    next(err);
  }
});

discoveryRouter.post('/alerts', async (req: AuthenticatedRequest, res, next) => {
  const schema = z.object({
    name: z.string().min(2),
    criteria: z.object({
      query: z.string().optional(),
      roles: z.array(z.string()).optional(),
      locations: z.array(z.string()).optional(),
      skills: z.array(z.string()).optional(),
      minSalaryLpa: z.number().nullable().optional(),
    }),
    frequency: z.enum(['instant', 'daily', 'weekly']).default('daily'),
    inAppEnabled: z.boolean().optional(),
    emailEnabled: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid alert criteria.' });
    return;
  }
  try {
    const alert = await createJobAlert(req.user!.id, parsed.data);
    res.status(201).json({ alert });
  } catch (err) {
    next(err);
  }
});

discoveryRouter.patch('/alerts/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const updated = await toggleJobAlert(req.user!.id, String(req.params.id), Boolean(req.body?.isActive));
    if (!updated) {
      res.status(404).json({ error: 'Alert not found.' });
      return;
    }
    res.json({ alert: updated });
  } catch (err) {
    next(err);
  }
});

discoveryRouter.delete('/alerts/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const deleted = await deleteJobAlert(req.user!.id, String(req.params.id));
    if (!deleted) {
      res.status(404).json({ error: 'Alert not found.' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

discoveryRouter.post('/alerts/notifications/:id/read', async (req: AuthenticatedRequest, res, next) => {
  try {
    await markAlertNotificationRead(req.user!.id, String(req.params.id));
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Companies & Analytics
discoveryRouter.get('/companies', async (req, res, next) => {
  const origin =
    req.query.origin === 'indian' || req.query.origin === 'global_in_india'
      ? req.query.origin
      : undefined;
  const categoryRaw = typeof req.query.category === 'string' ? req.query.category : '';
  const validCategories = new Set([
    'it_services',
    'product_startup',
    'global_tech_india',
    'consulting_finance',
  ]);
  const category = validCategories.has(categoryRaw)
    ? (categoryRaw as 'it_services' | 'product_startup' | 'global_tech_india' | 'consulting_finance')
    : undefined;

  try {
    res.json({
      companies: await listCompanies({
        origin,
        category,
        location: typeof req.query.location === 'string' ? req.query.location : undefined,
        search: typeof req.query.search === 'string' ? req.query.search : undefined,
        hiringOnly: req.query.hiringOnly === 'true',
      }),
    });
  } catch (err) {
    next(err);
  }
});

discoveryRouter.get('/analytics', async (req: AuthenticatedRequest, res, next) => {
  try {
    res.json(await getDiscoveryAnalytics(req.user!.id));
  } catch (err) {
    next(err);
  }
});

// Job detail, Save to Tracker, Report
discoveryRouter.get('/jobs/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const job = await getDiscoveredJobById(String(req.params.id));
    if (!job) {
      res.status(404).json({ error: 'Job listing not found.' });
      return;
    }
    await logJobActivity(req.user!.id, job.id, 'viewed');
    const [enriched] = await attachMatchAndSavedState(req.user!.id, [job]);
    res.json({ job: enriched });
  } catch (err) {
    next(err);
  }
});

discoveryRouter.post('/jobs/:id/save', async (req: AuthenticatedRequest, res, next) => {
  try {
    const saved = await saveDiscoveredJobToTracker(req.user!.id, String(req.params.id), {
      status: (req.body?.status as JobStatus | undefined) ?? 'saved',
      notes: typeof req.body?.notes === 'string' ? req.body.notes : undefined,
      followUpDate: typeof req.body?.followUpDate === 'string' ? req.body.followUpDate : undefined,
      resumeVersionId:
        typeof req.body?.resumeVersionId === 'string' ? req.body.resumeVersionId : undefined,
    });
    if (!saved) {
      res.status(404).json({ error: 'Discovered job not found.' });
      return;
    }
    res.status(201).json({ job: saved });
  } catch (err) {
    next(err);
  }
});

discoveryRouter.post('/jobs/:id/report', async (req: AuthenticatedRequest, res, next) => {
  const reason = typeof req.body?.reason === 'string' ? req.body.reason : 'Suspicious listing';
  try {
    const updated = await reportSuspiciousJob(String(req.params.id), reason);
    if (!updated) {
      res.status(404).json({ error: 'Job not found.' });
      return;
    }
    await logJobActivity(req.user!.id, updated.id, 'reported', { reason });
    res.json({ job: updated });
  } catch (err) {
    next(err);
  }
});
