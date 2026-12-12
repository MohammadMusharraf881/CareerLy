import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ClipboardCheck, Play, Clock, Bookmark, CheckCircle2, XCircle } from 'lucide-react';
import { api, ApiError } from '../api/client';
import { useToast } from '../context/ToastContext';
import type {
  AssessmentAttempt,
  AssessmentCategory,
  AssessmentQuestion,
  DifficultyLevel,
} from '../types';

const ACTIVE_ASSESSMENT_KEY = 'careerly_active_assessment_v1';

interface StoredActiveAssessment {
  selectedCategory: AssessmentCategory;
  selectedDifficulty: DifficultyLevel | 'mixed';
  activeQuestions: AssessmentQuestion[];
  questionSource: 'ai_generated' | 'verified_bank' | null;
  aiNotice: string;
  answers: number[];
  elapsedSeconds: number;
}

function loadStoredAssessment(): StoredActiveAssessment | null {
  try {
    const raw = sessionStorage.getItem(ACTIVE_ASSESSMENT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredActiveAssessment;
    if (!Array.isArray(parsed.activeQuestions) || parsed.activeQuestions.length === 0) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function AssessmentsPage() {
  const { showToast } = useToast();
  const [initialStored] = useState(() => loadStoredAssessment());
  const [categories, setCategories] = useState<
    Array<{ key: AssessmentCategory; label: string; questionCount: number }>
  >([]);
  const [attempts, setAttempts] = useState<AssessmentAttempt[]>([]);
  const [bookmarks, setBookmarks] = useState<AssessmentQuestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);

  const [selectedCategory, setSelectedCategory] = useState<AssessmentCategory>(
    initialStored?.selectedCategory ?? 'sql_databases'
  );
  const [selectedDifficulty, setSelectedDifficulty] = useState<DifficultyLevel | 'mixed'>(
    initialStored?.selectedDifficulty ?? 'mixed'
  );

  const [activeQuestions, setActiveQuestions] = useState<AssessmentQuestion[] | null>(
    initialStored?.activeQuestions ?? null
  );
  const [questionSource, setQuestionSource] = useState<'ai_generated' | 'verified_bank' | null>(
    initialStored?.questionSource ?? null
  );
  const [aiNotice, setAiNotice] = useState(initialStored?.aiNotice ?? '');
  const [answers, setAnswers] = useState<number[]>(initialStored?.answers ?? []);
  const [elapsedSeconds, setElapsedSeconds] = useState(initialStored?.elapsedSeconds ?? 0);
  const [latestResult, setLatestResult] = useState<AssessmentAttempt | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadMeta = () => {
    setLoading(true);
    api.assessments
      .meta()
      .then((res) => {
        setCategories(res.categories);
        setAttempts(res.attempts);
        setBookmarks(res.bookmarks);
      })
      .catch((err) => showToast(err.message || 'Failed to load assessments.', 'error'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadMeta();
  }, []);

  useEffect(() => {
    if (!activeQuestions) {
      sessionStorage.removeItem(ACTIVE_ASSESSMENT_KEY);
      return;
    }
    const payload: StoredActiveAssessment = {
      selectedCategory,
      selectedDifficulty,
      activeQuestions,
      questionSource,
      aiNotice,
      answers,
      elapsedSeconds,
    };
    sessionStorage.setItem(ACTIVE_ASSESSMENT_KEY, JSON.stringify(payload));
  }, [activeQuestions, selectedCategory, selectedDifficulty, questionSource, aiNotice, answers, elapsedSeconds]);

  useEffect(() => {
    if (!activeQuestions) return;
    const id = setInterval(() => setElapsedSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [activeQuestions]);

  const handleStartQuiz = async () => {
    if (starting) return;
    setStarting(true);
    try {
      const res = await api.assessments.getQuestions(selectedCategory, selectedDifficulty, 5);
      setActiveQuestions(res.questions);
      setQuestionSource(res.source ?? 'verified_bank');
      setAiNotice(res.notice ?? '');
      setAnswers(new Array(res.questions.length).fill(-1));
      setElapsedSeconds(0);
      setLatestResult(null);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to load questions.', 'error');
    } finally {
      setStarting(false);
    }
  };

  const handleSubmitQuiz = async () => {
    if (!activeQuestions) return;
    setSubmitting(true);
    try {
      const res = await api.assessments.submit({
        category: selectedCategory,
        difficulty: selectedDifficulty,
        questionIds: activeQuestions.map((q) => q.id),
        questions: activeQuestions,
        answers,
        timeTakenSeconds: elapsedSeconds,
      });
      setLatestResult(res.attempt);
      setActiveQuestions(null);
      setAttempts((prev) => [res.attempt, ...prev]);
      showToast(`Assessment submitted! Accuracy: ${res.attempt.accuracy}%`, 'success');
    } catch {
      showToast('Failed to submit assessment.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const toggleBookmark = async (q: AssessmentQuestion) => {
    const isBookmarked = bookmarks.some((b) => b.id === q.id);
    try {
      await api.assessments.toggleBookmark(q.id, !isBookmarked);
      if (isBookmarked) {
        setBookmarks((prev) => prev.filter((b) => b.id !== q.id));
      } else {
        setBookmarks((prev) => [q, ...prev]);
      }
    } catch {
      showToast('Failed to update bookmark.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Online Assessment Practice
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Practice timed aptitude, CS fundamentals, SQL, DSA, and role-specific multiple-choice assessments with detailed explanations.
        </p>
      </div>

      {/* Config Bar */}
      {!activeQuestions && (
        <div className="bg-white rounded-xl border border-slate-200 p-5 grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value as AssessmentCategory)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {categories.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label} ({c.questionCount} Qs)
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Difficulty</label>
            <select
              value={selectedDifficulty}
              onChange={(e) => setSelectedDifficulty(e.target.value as DifficultyLevel | 'mixed')}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="mixed">Mixed (All Levels)</option>
              <option value="beginner">Beginner</option>
              <option value="intermediate">Intermediate</option>
              <option value="advanced">Advanced</option>
            </select>
          </div>
          <button
            type="button"
            disabled={loading || starting}
            onClick={handleStartQuiz}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            <Play className="h-4 w-4" />
            <span>{starting ? 'Generating Questions...' : 'Start Practice Assessment'}</span>
          </button>
        </div>
      )}

      {/* Active Quiz */}
      {activeQuestions && (
        <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-6">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-slate-900">Assessment in Progress</h2>
                {questionSource && (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                      questionSource === 'ai_generated'
                        ? 'bg-indigo-50 text-indigo-700'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {questionSource === 'ai_generated' ? 'AI Generated' : 'Verified Starter Bank'}
                  </span>
                )}
              </div>
              {aiNotice && <p className="text-xs text-amber-700 mt-1">{aiNotice}</p>}
              <p className="text-xs text-slate-500 mt-0.5">
                Select the best option for each question, then submit to view explanations.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-800">
              <Clock className="h-3.5 w-3.5" />
              {Math.floor(elapsedSeconds / 60)}:{String(elapsedSeconds % 60).padStart(2, '0')}
            </span>
          </div>

          <div className="space-y-6">
            {activeQuestions.map((q, qIdx) => (
              <div key={q.id} className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-semibold text-slate-900">
                    {qIdx + 1}. {q.question}
                  </p>
                  <span className="text-[11px] px-2 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0 capitalize">
                    {q.difficulty}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {q.options.map((opt, oIdx) => {
                    const checked = answers[qIdx] === oIdx;
                    return (
                      <label
                        key={oIdx}
                        className={`flex items-center gap-2.5 rounded-lg border p-3 text-sm cursor-pointer transition-colors ${
                          checked
                            ? 'border-indigo-600 bg-indigo-50/70 text-indigo-900 font-medium'
                            : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                        }`}
                      >
                        <input
                          type="radio"
                          name={`q-${q.id}`}
                          checked={checked}
                          onChange={() =>
                            setAnswers((prev) => {
                              const next = [...prev];
                              next[qIdx] = oIdx;
                              return next;
                            })
                          }
                          className="text-indigo-600"
                        />
                        <span>{opt}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setActiveQuestions(null)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={handleSubmitQuiz}
              className="rounded-lg bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              {submitting ? 'Submitting...' : 'Submit Assessment'}
            </button>
          </div>
        </div>
      )}

      {/* Latest Result Summary & Explanations */}
      {latestResult && (
        <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Result Summary: {latestResult.accuracy}% Accuracy ({latestResult.correctCount}/
                {latestResult.totalQuestions})
              </h2>
              <p className="text-xs text-slate-500">Time taken: {latestResult.timeTakenSeconds}s</p>
            </div>
            {latestResult.weakTopics.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-3 py-1 rounded-full bg-amber-50 text-amber-800 text-xs font-semibold">
                  Weak Topics: {latestResult.weakTopics.join(', ')}
                </span>
                <Link
                  to={`/roadmaps?skills=${encodeURIComponent(latestResult.weakTopics.join(', '))}`}
                  className="px-3 py-1 rounded-lg bg-indigo-50 text-indigo-700 text-xs font-semibold hover:bg-indigo-100"
                >
                  Build Roadmap for Weak Topics
                </Link>
                <Link
                  to="/mock-interview"
                  className="px-3 py-1 rounded-lg border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50"
                >
                  Practice in Mock Interview
                </Link>
              </div>
            )}
          </div>

          <div className="space-y-3">
            {latestResult.questions.map((q, idx) => {
              const userAns = latestResult.answers[idx];
              const isCorrect = userAns === q.correctIndex;
              const isBookmarked = bookmarks.some((b) => b.id === q.id);

              return (
                <div key={q.id} className="rounded-lg border border-slate-200 p-4 space-y-2 text-sm">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2">
                      {isCorrect ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                      ) : (
                        <XCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                      )}
                      <p className="font-semibold text-slate-900">{q.question}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleBookmark(q)}
                      aria-label="Bookmark assessment question"
                      className={`p-1 rounded ${
                        isBookmarked ? 'text-amber-600' : 'text-slate-400 hover:text-slate-600'
                      }`}
                    >
                      <Bookmark className="h-4 w-4" fill={isBookmarked ? 'currentColor' : 'none'} />
                    </button>
                  </div>
                  <p className="text-xs text-slate-600">
                    Your answer: <strong>{userAns >= 0 ? q.options[userAns] : 'Unanswered'}</strong> ·
                    Correct answer: <strong className="text-emerald-700">{q.options[q.correctIndex]}</strong>
                  </p>
                  <p className="text-xs text-slate-700 bg-slate-50 rounded p-2.5">
                    <strong>Explanation:</strong> {q.explanation}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* History */}
      {!loading && attempts.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="flex items-center gap-2 mb-3">
            <ClipboardCheck className="h-4 w-4 text-indigo-600" />
            <h3 className="text-sm font-semibold text-slate-900">Practice History</h3>
          </div>
          <div className="divide-y divide-slate-100 text-sm">
            {attempts.map((a) => (
              <div key={a.id} className="py-2.5 flex items-center justify-between">
                <div>
                  <p className="font-medium text-slate-900 capitalize">
                    {a.category.replace(/_/g, ' ')} ({a.difficulty})
                  </p>
                  <p className="text-xs text-slate-500">
                    {new Date(a.createdAt).toLocaleDateString('en-IN')} · {a.timeTakenSeconds}s
                    {a.weakTopics.length > 0 ? ` · Missed: ${a.weakTopics.join(', ')}` : ''}
                  </p>
                </div>
                <span
                  className={`text-xs font-bold px-2.5 py-1 rounded-full ${
                    a.accuracy >= 70
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-amber-50 text-amber-800'
                  }`}
                >
                  {a.accuracy}% ({a.correctCount}/{a.totalQuestions})
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
