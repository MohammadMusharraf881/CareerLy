import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthenticatedRequest } from '../middleware/authMiddleware.js';
import {
  getComprehensiveCareerAnalytics,
  recordApplicationOutcome,
  type AnalyticsPeriod,
} from '../services/careerAnalyticsService.js';
import {
  createCareerGoal,
  deleteCareerGoal,
  evaluateRoleReadiness,
  evolveRoadmapForNewRole,
  generateCareerGrowthReport,
  getAnalyticsPrivacy,
  getNextBestActions,
  listCareerGoals,
  ROLE_SKILL_BENCHMARKS,
  setNextBestActionState,
  toggleGoalMilestone,
  updateAnalyticsPrivacy,
} from '../services/readinessAndActionService.js';
import {
  getCareerSnapshot,
  refreshCareerSnapshot,
} from '../services/careerSnapshotService.js';
import { listUserSkillEvidence } from '../services/skillEvidenceService.js';

export const intelligenceRouter = Router();
intelligenceRouter.use(requireAuth);

intelligenceRouter.get('/snapshot', async (req: AuthenticatedRequest, res, next) => {
  try {
    const snapshot = await getCareerSnapshot(req.user!.id);
    res.json({ snapshot });
  } catch (err) {
    next(err);
  }
});

intelligenceRouter.post('/snapshot/refresh', async (req: AuthenticatedRequest, res, next) => {
  try {
    const snapshot = await refreshCareerSnapshot(req.user!.id);
    res.json({ snapshot });
  } catch (err) {
    next(err);
  }
});

intelligenceRouter.get('/skills', async (req: AuthenticatedRequest, res, next) => {
  try {
    const snapshot = await getCareerSnapshot(req.user!.id);
    const evidence = await listUserSkillEvidence(req.user!.id);
    res.json({
      skills: snapshot.skillsOverview,
      evidence,
      summary: snapshot.evidenceSummary,
      freshnessStatus: snapshot.freshnessStatus,
      generatedAt: snapshot.generatedAt,
    });
  } catch (err) {
    next(err);
  }
});

intelligenceRouter.get('/analytics', async (req: AuthenticatedRequest, res) => {
  const period = (req.query.period as AnalyticsPeriod) || '30d';
  const startDate = typeof req.query.startDate === 'string' ? req.query.startDate : undefined;
  const endDate = typeof req.query.endDate === 'string' ? req.query.endDate : undefined;
  const data = await getComprehensiveCareerAnalytics(req.user!.id, period, startDate, endDate);
  res.json(data);
});

intelligenceRouter.post('/outcomes', async (req: AuthenticatedRequest, res, next) => {
  const schema = z.object({
    targetJobId: z.string().min(1),
    outcome: z.enum(['assessment', 'interview', 'offer_received', 'rejected', 'withdrawn']),
    rejectionReason: z.string().optional(),
    interviewFeedback: z.string().optional(),
    responseDays: z.number().int().min(0).max(365).nullable().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid outcome payload.' });
    return;
  }
  try {
    const recorded = await recordApplicationOutcome(req.user!.id, parsed.data);
    if (!recorded) {
      res.status(404).json({ error: 'Target job not found.' });
      return;
    }
    res.status(201).json({ outcome: recorded });
  } catch (err) {
    next(err);
  }
});

intelligenceRouter.get('/readiness', async (req: AuthenticatedRequest, res, next) => {
  try {
    const role =
      typeof req.query.role === 'string' && req.query.role.trim()
        ? req.query.role.trim()
        : 'Data Analyst';
    const readiness = await evaluateRoleReadiness(req.user!.id, role);
    res.json({
      readiness,
      availableRoles: Object.keys(ROLE_SKILL_BENCHMARKS),
    });
  } catch (err) {
    next(err);
  }
});

intelligenceRouter.get('/next-actions', async (req: AuthenticatedRequest, res, next) => {
  try {
    const actions = await getNextBestActions(req.user!.id);
    res.json({ actions });
  } catch (err) {
    next(err);
  }
});

intelligenceRouter.post('/next-actions/:key/state', async (req: AuthenticatedRequest, res, next) => {
  try {
    const schema = z.object({ status: z.enum(['completed', 'dismissed']) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid action state.' });
      return;
    }
    await setNextBestActionState(req.user!.id, String(req.params.key), parsed.data.status);
    res.json({ actions: await getNextBestActions(req.user!.id) });
  } catch (err) {
    next(err);
  }
});

intelligenceRouter.post('/roadmaps/:id/evolve', async (req: AuthenticatedRequest, res, next) => {
  const schema = z.object({ newTargetRole: z.string().min(2) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please specify a new target role.' });
    return;
  }
  try {
    const evolved = await evolveRoadmapForNewRole(
      req.user!.id,
      String(req.params.id),
      parsed.data.newTargetRole
    );
    if (!evolved) {
      res.status(404).json({ error: 'Roadmap not found.' });
      return;
    }
    res.json({ roadmap: evolved });
  } catch (err) {
    next(err);
  }
});

intelligenceRouter.get('/goals', async (req: AuthenticatedRequest, res, next) => {
  try {
    res.json({ goals: await listCareerGoals(req.user!.id) });
  } catch (err) {
    next(err);
  }
});

intelligenceRouter.post('/goals', async (req: AuthenticatedRequest, res, next) => {
  const schema = z.object({
    title: z.string().min(2, 'Goal title is required'),
    targetRole: z.string().optional(),
    targetDate: z.string().optional(),
    milestones: z.array(z.string()).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid goal input.' });
    return;
  }
  try {
    const goal = await createCareerGoal(req.user!.id, parsed.data);
    res.status(201).json({ goal });
  } catch (err) {
    next(err);
  }
});

intelligenceRouter.patch('/goals/:id/milestones/:milestoneId', async (req: AuthenticatedRequest, res, next) => {
  const schema = z.object({ completed: z.boolean() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid milestone update.' });
    return;
  }
  try {
    const updated = await toggleGoalMilestone(
      req.user!.id,
      String(req.params.id),
      String(req.params.milestoneId),
      parsed.data.completed
    );
    if (!updated) {
      res.status(404).json({ error: 'Goal or milestone not found.' });
      return;
    }
    res.json({ goal: updated });
  } catch (err) {
    next(err);
  }
});

intelligenceRouter.delete('/goals/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const deleted = await deleteCareerGoal(req.user!.id, String(req.params.id));
    if (!deleted) {
      res.status(404).json({ error: 'Goal not found.' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

intelligenceRouter.get('/report', async (req: AuthenticatedRequest, res, next) => {
  try {
    const period = (req.query.period as AnalyticsPeriod) || '30d';
    const startDate = typeof req.query.startDate === 'string' ? req.query.startDate : undefined;
    const endDate = typeof req.query.endDate === 'string' ? req.query.endDate : undefined;
    const report = await generateCareerGrowthReport(req.user!.id, period, startDate, endDate);
    res.json(report);
  } catch (err) {
    next(err);
  }
});

intelligenceRouter.get('/privacy', async (req: AuthenticatedRequest, res, next) => {
  try {
    res.json({ privacy: await getAnalyticsPrivacy(req.user!.id) });
  } catch (err) {
    next(err);
  }
});

intelligenceRouter.put('/privacy', async (req: AuthenticatedRequest, res, next) => {
  const schema = z.object({
    includeInTrends: z.boolean(),
    defaultPeriod: z.string(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid privacy preferences.' });
    return;
  }
  try {
    res.json({ privacy: await updateAnalyticsPrivacy(req.user!.id, parsed.data) });
  } catch (err) {
    next(err);
  }
});
