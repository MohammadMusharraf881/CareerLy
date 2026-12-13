import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthenticatedRequest } from '../middleware/authMiddleware.js';
import {
  createTargetJob,
  deleteTargetJob,
  getTargetJob,
  listTargetJobs,
  updateTargetJobStatus,
} from '../services/jobService.js';

export const jobRouter = Router();
jobRouter.use(requireAuth);

jobRouter.get('/', async (req: AuthenticatedRequest, res) => {
  const jobs = await listTargetJobs(req.user!.id);
  res.json({ jobs });
});

jobRouter.post('/', async (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    title: z.string().min(2, 'Job title is required'),
    company: z.string().optional(),
    location: z.string().optional(),
    description: z.string().min(20, 'Please paste the job description (at least 20 characters).'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid job input.' });
    return;
  }

  const job = await createTargetJob(req.user!.id, parsed.data);
  res.status(201).json({ job });
});

jobRouter.get('/:id', async (req: AuthenticatedRequest, res) => {
  const job = await getTargetJob(req.user!.id, String(req.params.id));
  if (!job) {
    res.status(404).json({ error: 'Target job not found.' });
    return;
  }
  res.json({ job });
});

jobRouter.patch('/:id/status', async (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    status: z.enum([
      'saved',
      'planning_to_apply',
      'preparing',
      'applied',
      'assessment',
      'interview',
      'interviewing',
      'offer',
      'offer_received',
      'rejected',
      'withdrawn',
    ]),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid status value.' });
    return;
  }
  const updated = await updateTargetJobStatus(req.user!.id, String(req.params.id), parsed.data.status);
  if (!updated) {
    res.status(404).json({ error: 'Target job not found.' });
    return;
  }
  res.json({ job: updated });
});

jobRouter.delete('/:id', async (req: AuthenticatedRequest, res) => {
  const deleted = await deleteTargetJob(req.user!.id, String(req.params.id));
  if (!deleted) {
    res.status(404).json({ error: 'Target job not found.' });
    return;
  }
  res.json({ ok: true });
});
