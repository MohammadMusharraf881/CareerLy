import crypto from 'node:crypto';
import { z } from 'zod';
import { getAsyncDb } from '../db/dbAdapter.js';
import { ASSESSMENT_BANK, ASSESSMENT_CATEGORY_LABELS } from '../data/assessmentBank.js';
import type {
  AssessmentAttempt,
  AssessmentCategory,
  AssessmentQuestion,
  DifficultyLevel,
} from '../types/index.js';
import { AiUnavailableError, generateStructuredAiJson, sanitizeUntrustedText } from './aiProviderService.js';
import { getCareerProfile } from './profileService.js';
import { invalidateCareerSnapshotAsync } from './snapshotInvalidation.js';

export function getAssessmentCategories() {
  return (Object.keys(ASSESSMENT_CATEGORY_LABELS) as AssessmentCategory[]).map((key) => ({
    key,
    label: ASSESSMENT_CATEGORY_LABELS[key],
    questionCount: ASSESSMENT_BANK.filter((q) => q.category === key).length,
  }));
}

export function getPracticeQuestions(
  category: AssessmentCategory,
  difficulty: DifficultyLevel | 'mixed' = 'mixed',
  limit = 10
): AssessmentQuestion[] {
  let pool = ASSESSMENT_BANK.filter((q) => q.category === category);
  if (difficulty !== 'mixed') {
    const filtered = pool.filter((q) => q.difficulty === difficulty);
    if (filtered.length > 0) pool = filtered;
  }
  return pool.slice(0, Math.max(1, limit));
}

const aiQuestionsSchema = z.object({
  questions: z
    .array(
      z.object({
        topic: z.string().min(2),
        difficulty: z.enum(['beginner', 'intermediate', 'advanced']),
        question: z.string().min(10),
        options: z.array(z.string().min(1)).length(4),
        correctIndex: z.number().int().min(0).max(3),
        explanation: z.string().min(10),
      })
    )
    .min(1),
});

export async function generateDynamicAssessmentQuestions(
  userId: string,
  input: {
    category: AssessmentCategory;
    difficulty: DifficultyLevel | 'mixed';
    count?: number;
    customTopic?: string;
    targetRole?: string;
  }
): Promise<{
  questions: Array<AssessmentQuestion & { source: 'ai_generated' | 'verified_bank' }>;
  source: 'ai_generated' | 'verified_bank';
  provider?: string;
  model?: string;
  notice?: string;
}> {
  const count = Math.min(10, Math.max(3, input.count ?? 5));
  const categoryLabel = ASSESSMENT_CATEGORY_LABELS[input.category] || input.category;
  const profile = await getCareerProfile(userId);
  const recentAttempts = (await listAssessmentAttempts(userId)).slice(0, 3);
  const weakTopics = Array.from(new Set(recentAttempts.flatMap((a) => a.weakTopics)));

  try {
    const res = await generateStructuredAiJson({
      userId,
      feature: 'dynamic_assessment',
      systemPrompt:
        'You are an expert technical and aptitude assessment author for Indian job seekers. Generate unambiguous, accurate single-choice MCQs with 4 distinct options, 1 clearly correct answer (correctIndex 0-3), and a concise explanation. Return a JSON object with exact shape: {"questions":[{"topic":"string","difficulty":"beginner"|"intermediate"|"advanced","question":"string","options":["A","B","C","D"],"correctIndex":0,"explanation":"string"}]}. Generate exactly the requested count of unique questions.',
      userPrompt: JSON.stringify({
        category: categoryLabel,
        customTopic: input.customTopic ? sanitizeUntrustedText(input.customTopic, 120) : undefined,
        difficulty: input.difficulty,
        count,
        targetRole: input.targetRole ? sanitizeUntrustedText(input.targetRole, 120) : undefined,
        candidateSkills: [...profile.skills.languages, ...profile.skills.frameworks, ...profile.skills.technical].slice(0, 10),
        weakTopicsToReinforce: weakTopics.slice(0, 5),
      }),
      schema: aiQuestionsSchema,
      temperature: 0.4,
    });

    const seen = new Set<string>();
    const questions = res.data.questions
      .filter((q) => {
        const key = q.question.trim().toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .map((q) => ({
        id: `ai-${crypto.randomUUID()}`,
        category: input.category,
        topic: q.topic,
        difficulty: q.difficulty,
        question: q.question,
        options: q.options,
        correctIndex: q.correctIndex,
        explanation: q.explanation,
        source: 'ai_generated' as const,
      }));

    return {
      questions,
      source: 'ai_generated',
      provider: res.provider,
      model: res.model,
    };
  } catch (err) {
    const bankQuestions = getPracticeQuestions(input.category, input.difficulty, count).map((q) => ({
      ...q,
      source: 'verified_bank' as const,
    }));
    const notice =
      err instanceof AiUnavailableError
        ? `${err.message} Showing verified starter bank questions instead.`
        : 'AI generation temporarily unavailable. Showing verified starter bank questions.';

    return {
      questions: bankQuestions,
      source: 'verified_bank',
      notice,
    };
  }
}

export async function submitAssessmentAttempt(
  userId: string,
  input: {
    category: AssessmentCategory;
    difficulty: DifficultyLevel | 'mixed';
    questionIds: string[];
    questions?: AssessmentQuestion[];
    answers: number[];
    timeTakenSeconds: number;
  }
): Promise<AssessmentAttempt> {
  const questions: AssessmentQuestion[] =
    input.questions && input.questions.length > 0
      ? input.questions
      : input.questionIds
          .map((id) => ASSESSMENT_BANK.find((q) => q.id === id))
          .filter((q): q is AssessmentQuestion => Boolean(q));

  let correctCount = 0;
  const weakTopicSet = new Set<string>();

  questions.forEach((q, idx) => {
    const ans = input.answers[idx] ?? -1;
    if (ans === q.correctIndex) {
      correctCount++;
    } else {
      weakTopicSet.add(q.topic);
    }
  });

  const totalQuestions = questions.length;
  const accuracy = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;
  const weakTopics = Array.from(weakTopicSet);

  const recommendations: string[] = [];
  if (weakTopics.length > 0) {
    recommendations.push(`Revise these topics where mistakes occurred: ${weakTopics.join(', ')}.`);
  }
  if (accuracy < 70) {
    recommendations.push(
      `Review the explanations below and retake ${ASSESSMENT_CATEGORY_LABELS[input.category]} practice to build consistency.`
    );
  } else {
    recommendations.push(
      `Good accuracy (${accuracy}%). Remember that assessment practice builds conceptual fluency and complements real project work.`
    );
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const db = getAsyncDb();

  await db.run(
    `INSERT INTO assessment_attempts (
      id, user_id, category, difficulty, total_questions, correct_count, accuracy,
      time_taken_seconds, questions_json, answers_json, weak_topics_json, recommendations_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    userId,
    input.category,
    input.difficulty,
    totalQuestions,
    correctCount,
    accuracy,
    Math.max(0, Math.round(input.timeTakenSeconds)),
    JSON.stringify(questions),
    JSON.stringify(input.answers),
    JSON.stringify(weakTopics),
    JSON.stringify(recommendations),
    now
  );

  await invalidateCareerSnapshotAsync(userId, 'assessment_submitted');

  return {
    id,
    userId,
    category: input.category,
    difficulty: input.difficulty,
    totalQuestions,
    correctCount,
    accuracy,
    timeTakenSeconds: Math.max(0, Math.round(input.timeTakenSeconds)),
    questions,
    answers: input.answers,
    weakTopics,
    recommendations,
    createdAt: now,
  };
}

export async function listAssessmentAttempts(userId: string): Promise<AssessmentAttempt[]> {
  const db = getAsyncDb();
  const rows = await db.all<{
    id: string;
    user_id: string;
    category: string;
    difficulty: string;
    total_questions: number;
    correct_count: number;
    accuracy: number;
    time_taken_seconds: number;
    questions_json: string;
    answers_json: string;
    weak_topics_json: string;
    recommendations_json: string;
    created_at: string;
  }>('SELECT * FROM assessment_attempts WHERE user_id = ? ORDER BY created_at DESC', userId);

  return rows.map((r) => ({
    id: r.id,
    userId: r.user_id,
    category: r.category as AssessmentCategory,
    difficulty: r.difficulty as DifficultyLevel | 'mixed',
    totalQuestions: r.total_questions,
    correctCount: r.correct_count,
    accuracy: r.accuracy,
    timeTakenSeconds: r.time_taken_seconds,
    questions: JSON.parse(r.questions_json) as AssessmentQuestion[],
    answers: JSON.parse(r.answers_json) as number[],
    weakTopics: JSON.parse(r.weak_topics_json) as string[],
    recommendations: JSON.parse(r.recommendations_json) as string[],
    createdAt: r.created_at,
  }));
}

export async function toggleBookmarkAssessmentQuestion(
  userId: string,
  questionId: string,
  bookmarked: boolean,
  questionSnapshot?: AssessmentQuestion
): Promise<boolean> {
  const db = getAsyncDb();
  if (bookmarked) {
    const q = questionSnapshot ?? ASSESSMENT_BANK.find((item) => item.id === questionId);
    if (!q) return false;
    await db.run(
      `INSERT OR IGNORE INTO bookmarked_assessment_questions (id, user_id, question_id, category, question_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      crypto.randomUUID(),
      userId,
      q.id,
      q.category,
      JSON.stringify(q),
      new Date().toISOString()
    );
    return true;
  } else {
    await db.run(
      'DELETE FROM bookmarked_assessment_questions WHERE user_id = ? AND question_id = ?',
      userId,
      questionId
    );
    return true;
  }
}

export async function listBookmarkedAssessmentQuestions(userId: string): Promise<AssessmentQuestion[]> {
  const db = getAsyncDb();
  const rows = await db.all<{ question_json: string }>(
    'SELECT question_json FROM bookmarked_assessment_questions WHERE user_id = ? ORDER BY created_at DESC',
    userId
  );
  return rows.map((r) => JSON.parse(r.question_json) as AssessmentQuestion);
}
