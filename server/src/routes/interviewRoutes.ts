import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthenticatedRequest } from '../middleware/authMiddleware.js';
import {
  completeMockInterviewSession,
  generateAndSaveQuestions,
  getMockInterview,
  listInterviewQuestions,
  listMockInterviews,
  listPracticeHistory,
  startMockInterview,
  submitMockInterviewTurn,
  submitPracticeAnswer,
  toggleBookmarkQuestion,
} from '../services/interviewService.js';

export const interviewRouter = Router();
interviewRouter.use(requireAuth);

const categoryEnum = z.enum([
  'technical',
  'hr',
  'behavioral',
  'project',
  'role_specific',
  'experience',
  'company_specific',
]);

interviewRouter.get('/questions', async (req: AuthenticatedRequest, res, next) => {
  try {
    const bookmarkedOnly = req.query.bookmarked === 'true';
    const questions = await listInterviewQuestions(req.user!.id, { bookmarkedOnly });
    const history = await listPracticeHistory(req.user!.id);
    res.json({ questions, history });
  } catch (err) {
    next(err);
  }
});

interviewRouter.post('/questions/generate', async (req: AuthenticatedRequest, res, next) => {
  const schema = z.object({
    targetJobId: z.string().nullable().optional(),
    category: categoryEnum,
    difficulty: z.enum(['beginner', 'intermediate', 'advanced']).default('intermediate'),
    count: z.number().int().min(1).max(6).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid question generation parameters.' });
    return;
  }
  try {
    const questions = await generateAndSaveQuestions(req.user!.id, parsed.data);
    res.status(201).json({ questions });
  } catch (err) {
    next(err);
  }
});

interviewRouter.patch('/questions/:id/bookmark', async (req: AuthenticatedRequest, res, next) => {
  const schema = z.object({ bookmarked: z.boolean() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid bookmark payload.' });
    return;
  }
  try {
    const updated = await toggleBookmarkQuestion(
      req.user!.id,
      String(req.params.id),
      parsed.data.bookmarked
    );
    if (!updated) {
      res.status(404).json({ error: 'Question not found.' });
      return;
    }
    res.json({ question: updated });
  } catch (err) {
    next(err);
  }
});

interviewRouter.post('/questions/:id/evaluate', async (req: AuthenticatedRequest, res, next) => {
  const schema = z.object({
    answer: z.string().min(5, 'Please write a longer answer before submitting for evaluation.'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid answer.' });
    return;
  }
  try {
    const entry = await submitPracticeAnswer(req.user!.id, String(req.params.id), parsed.data.answer);
    if (!entry) {
      res.status(404).json({ error: 'Question not found.' });
      return;
    }
    res.status(201).json({ entry });
  } catch (err) {
    next(err);
  }
});

// Mock Interviews
interviewRouter.get('/mock', async (req: AuthenticatedRequest, res) => {
  const sessions = await listMockInterviews(req.user!.id);
  res.json({ sessions });
});

interviewRouter.post('/mock', async (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    targetJobId: z.string().nullable().optional(),
    roleTitle: z.string().optional(),
    categories: z.array(categoryEnum).min(1),
    difficulty: z.enum(['beginner', 'intermediate', 'advanced']).optional(),
    timeLimitMinutes: z.number().int().min(5).max(60).nullable().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid mock interview configuration.' });
    return;
  }
  const session = await startMockInterview(req.user!.id, parsed.data);
  res.status(201).json({ session });
});

interviewRouter.get('/mock/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const session = await getMockInterview(req.user!.id, String(req.params.id));
    if (!session) {
      res.status(404).json({ error: 'Mock interview session not found.' });
      return;
    }
    res.json({ session });
  } catch (err) {
    next(err);
  }
});

interviewRouter.post('/mock/:id/answer', async (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    answer: z.string().min(3, 'Please enter your answer.'),
    isVoiceMode: z.boolean().optional(),
    durationSeconds: z.number().min(0).max(3600).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid answer.' });
    return;
  }
  const session = await submitMockInterviewTurn(
    req.user!.id,
    String(req.params.id),
    parsed.data.answer,
    {
      isVoiceMode: parsed.data.isVoiceMode,
      durationSeconds: parsed.data.durationSeconds,
    }
  );
  if (!session) {
    res.status(404).json({ error: 'Mock interview session not found.' });
    return;
  }
  res.json({ session });
});

interviewRouter.post('/mock/:id/finish', async (req: AuthenticatedRequest, res, next) => {
  try {
    const session = await completeMockInterviewSession(req.user!.id, String(req.params.id));
    if (!session) {
      res.status(404).json({ error: 'Mock interview session not found.' });
      return;
    }
    res.json({ session });
  } catch (err) {
    next(err);
  }
});
