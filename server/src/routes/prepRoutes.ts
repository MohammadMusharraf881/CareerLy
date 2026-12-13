import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthenticatedRequest } from '../middleware/authMiddleware.js';
import { getPreparationDashboard } from '../services/prepDashboardService.js';
import {
  clearAssistantMessages,
  generateAssistantReply,
  listAssistantMessages,
} from '../services/assistantService.js';

export const prepRouter = Router();
prepRouter.use(requireAuth);

prepRouter.get('/dashboard', async (req: AuthenticatedRequest, res, next) => {
  try {
    const data = await getPreparationDashboard(req.user!.id);
    res.json(data);
  } catch (err) {
    next(err);
  }
});

prepRouter.get('/assistant', async (req: AuthenticatedRequest, res, next) => {
  try {
    const messages = await listAssistantMessages(req.user!.id);
    res.json({ messages });
  } catch (err) {
    next(err);
  }
});

prepRouter.post('/assistant', async (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    prompt: z.string().min(2, 'Please enter a question for Careerly Assistant.'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid prompt.' });
    return;
  }
  const added = await generateAssistantReply(req.user!.id, parsed.data.prompt);
  res.status(201).json({ messages: added });
});

prepRouter.delete('/assistant', async (req: AuthenticatedRequest, res, next) => {
  try {
    await clearAssistantMessages(req.user!.id);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
