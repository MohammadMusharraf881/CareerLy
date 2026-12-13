import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthenticatedRequest } from '../middleware/authMiddleware.js';
import {
  generateDynamicAssessmentQuestions,
  getAssessmentCategories,
  getPracticeQuestions,
  listAssessmentAttempts,
  listBookmarkedAssessmentQuestions,
  submitAssessmentAttempt,
  toggleBookmarkAssessmentQuestion,
} from '../services/assessmentService.js';
import type { AssessmentCategory, DifficultyLevel } from '../types/index.js';

export const assessmentRouter = Router();
assessmentRouter.use(requireAuth);

assessmentRouter.get('/meta', async (req: AuthenticatedRequest, res, next) => {
  try {
    res.json({
      categories: getAssessmentCategories(),
      attempts: await listAssessmentAttempts(req.user!.id),
      bookmarks: await listBookmarkedAssessmentQuestions(req.user!.id),
    });
  } catch (err) {
    next(err);
  }
});

assessmentRouter.get('/questions', async (req: AuthenticatedRequest, res) => {
  const category = (req.query.category as AssessmentCategory) || 'sql_databases';
  const difficulty = (req.query.difficulty as DifficultyLevel | 'mixed') || 'mixed';
  const limit = Number(req.query.limit || 5);
  const mode = req.query.mode === 'bank' ? 'bank' : 'ai';

  if (mode === 'bank') {
    const questions = getPracticeQuestions(category, difficulty, limit).map((q) => ({
      ...q,
      source: 'verified_bank' as const,
    }));
    res.json({ questions, source: 'verified_bank' });
    return;
  }

  const result = await generateDynamicAssessmentQuestions(req.user!.id, {
    category,
    difficulty,
    count: limit,
    customTopic: typeof req.query.topic === 'string' ? req.query.topic : undefined,
    targetRole: typeof req.query.role === 'string' ? req.query.role : undefined,
  });
  res.json(result);
});

assessmentRouter.post('/submit', async (req: AuthenticatedRequest, res, next) => {
  const schema = z.object({
    category: z.string(),
    difficulty: z.enum(['beginner', 'intermediate', 'advanced', 'mixed']),
    questionIds: z.array(z.string()).min(1),
    questions: z.array(z.any()).optional(),
    answers: z.array(z.number().int()),
    timeTakenSeconds: z.number().min(0),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid assessment submission.' });
    return;
  }
  try {
    const attempt = await submitAssessmentAttempt(req.user!.id, {
      ...parsed.data,
      category: parsed.data.category as AssessmentCategory,
    });
    res.status(201).json({ attempt });
  } catch (err) {
    next(err);
  }
});

assessmentRouter.post('/bookmark', async (req: AuthenticatedRequest, res, next) => {
  const schema = z.object({
    questionId: z.string(),
    bookmarked: z.boolean(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid bookmark request.' });
    return;
  }
  try {
    const ok = await toggleBookmarkAssessmentQuestion(
      req.user!.id,
      parsed.data.questionId,
      parsed.data.bookmarked,
      req.body?.question
    );
    res.json({ ok });
  } catch (err) {
    next(err);
  }
});
