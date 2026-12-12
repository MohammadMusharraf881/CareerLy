import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthenticatedRequest } from '../middleware/authMiddleware.js';
import {
  deleteLearningRoadmap,
  generateLearningRoadmap,
  listLearningRoadmaps,
  toggleRoadmapTask,
  updateRoadmapTargetDate,
  updateSkillProficiency,
} from '../services/roadmapService.js';

export const roadmapRouter = Router();
roadmapRouter.use(requireAuth);

roadmapRouter.get('/', (req: AuthenticatedRequest, res) => {
  const roadmaps = listLearningRoadmaps(req.user!.id);
  res.json({ roadmaps });
});

roadmapRouter.post('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const schema = z.object({
      targetJobId: z.string().nullable().optional(),
      title: z.string().optional(),
      customSkills: z.array(z.string()).optional(),
      targetDate: z.string().optional(),
      hoursPerWeek: z.number().int().min(2).max(40).optional(),
      includeAssessmentWeaknesses: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid roadmap parameters.' });
      return;
    }
    const roadmap = await generateLearningRoadmap(req.user!.id, parsed.data);
    res.status(201).json({ roadmap });
  } catch (err) {
    next(err);
  }
});

roadmapRouter.patch('/:id/tasks/:taskId', (req: AuthenticatedRequest, res) => {
  const schema = z.object({ completed: z.boolean() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid task update.' });
    return;
  }
  const updated = toggleRoadmapTask(
    req.user!.id,
    String(req.params.id),
    String(req.params.taskId),
    parsed.data.completed
  );
  if (!updated) {
    res.status(404).json({ error: 'Roadmap or task not found.' });
    return;
  }
  res.json({ roadmap: updated });
});

roadmapRouter.patch('/:id/proficiency', (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    skill: z.string().min(1),
    proficiency: z.enum(['not_started', 'beginner', 'intermediate', 'good', 'strong']),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid proficiency update.' });
    return;
  }
  const updated = updateSkillProficiency(
    req.user!.id,
    String(req.params.id),
    parsed.data.skill,
    parsed.data.proficiency
  );
  if (!updated) {
    res.status(404).json({ error: 'Roadmap or skill not found.' });
    return;
  }
  res.json({ roadmap: updated });
});

roadmapRouter.patch('/:id/target-date', (req: AuthenticatedRequest, res) => {
  const schema = z.object({ targetDate: z.string() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid target date.' });
    return;
  }
  const updated = updateRoadmapTargetDate(req.user!.id, String(req.params.id), parsed.data.targetDate);
  if (!updated) {
    res.status(404).json({ error: 'Roadmap not found.' });
    return;
  }
  res.json({ roadmap: updated });
});

roadmapRouter.delete('/:id', (req: AuthenticatedRequest, res) => {
  const deleted = deleteLearningRoadmap(req.user!.id, String(req.params.id));
  if (!deleted) {
    res.status(404).json({ error: 'Roadmap not found.' });
    return;
  }
  res.json({ ok: true });
});
