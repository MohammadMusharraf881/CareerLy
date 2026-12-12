import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthenticatedRequest } from '../middleware/authMiddleware.js';
import {
  applySuggestionAction,
  createResumeVersion,
  deleteResumeVersion,
  exportResumeVersionMarkdown,
  getResumeVersion,
  listResumeVersions,
} from '../services/resumeImprovementService.js';

export const resumeImprovementRouter = Router();
resumeImprovementRouter.use(requireAuth);

resumeImprovementRouter.get('/', (req: AuthenticatedRequest, res) => {
  const versions = listResumeVersions(req.user!.id);
  res.json({ versions });
});

resumeImprovementRouter.post('/', async (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    targetJobId: z.string().nullable().optional(),
    versionName: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid input.' });
    return;
  }
  const version = await createResumeVersion(req.user!.id, parsed.data);
  res.status(201).json({ version });
});

resumeImprovementRouter.patch('/:id/suggestions/:suggestionId', (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    status: z.enum(['pending', 'accepted', 'rejected', 'edited']),
    editedText: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid suggestion update.' });
    return;
  }
  const updated = applySuggestionAction(
    req.user!.id,
    String(req.params.id),
    String(req.params.suggestionId),
    parsed.data.status,
    parsed.data.editedText
  );
  if (!updated) {
    res.status(404).json({ error: 'Resume version or suggestion not found.' });
    return;
  }
  res.json({ version: updated });
});

resumeImprovementRouter.get('/:id/export', (req: AuthenticatedRequest, res) => {
  const version = getResumeVersion(req.user!.id, String(req.params.id));
  if (!version) {
    res.status(404).json({ error: 'Resume version not found.' });
    return;
  }
  const markdown = exportResumeVersionMarkdown(version);
  res.json({ markdown, filename: `${version.versionName.replace(/[^a-z0-9_-]+/gi, '_')}.md` });
});

resumeImprovementRouter.delete('/:id', (req: AuthenticatedRequest, res) => {
  const deleted = deleteResumeVersion(req.user!.id, String(req.params.id));
  if (!deleted) {
    res.status(404).json({ error: 'Resume version not found.' });
    return;
  }
  res.json({ ok: true });
});
