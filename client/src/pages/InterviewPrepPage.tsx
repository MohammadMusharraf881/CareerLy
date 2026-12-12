import { useEffect, useState } from 'react';
import {
  MessageSquare,
  Bookmark,
  Sparkles,
  Send,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { api, ApiError } from '../api/client';
import { useToast } from '../context/ToastContext';
import type {
  DifficultyLevel,
  InterviewCategory,
  InterviewPracticeEntry,
  InterviewQuestion,
  TargetJob,
} from '../types';

const CATEGORIES: Array<{ value: InterviewCategory; label: string }> = [
  { value: 'technical', label: 'Technical' },
  { value: 'project', label: 'Project-Based' },
  { value: 'behavioral', label: 'Behavioral (STAR)' },
  { value: 'hr', label: 'HR Screening' },
  { value: 'role_specific', label: 'Role-Specific' },
  { value: 'experience', label: 'Experience-Based' },
  { value: 'company_specific', label: 'Company-Specific' },
];

export function InterviewPrepPage() {
  const { showToast } = useToast();
  const [questions, setQuestions] = useState<InterviewQuestion[]>([]);
  const [history, setHistory] = useState<InterviewPracticeEntry[]>([]);
  const [jobs, setJobs] = useState<TargetJob[]>([]);
  const [loading, setLoading] = useState(true);

  const [targetJobId, setTargetJobId] = useState('');
  const [category, setCategory] = useState<InterviewCategory>('technical');
  const [difficulty, setDifficulty] = useState<DifficultyLevel>('intermediate');
  const [bookmarkedOnly, setBookmarkedOnly] = useState(false);
  const [generating, setGenerating] = useState(false);

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [answerDrafts, setAnswerDrafts] = useState<Record<string, string>>({});
  const [evaluatingId, setEvaluatingId] = useState<string | null>(null);

  const loadData = (bOnly = bookmarkedOnly) => {
    setLoading(true);
    Promise.all([api.interviews.listQuestions(bOnly), api.jobs.list()])
      .then(([qRes, jRes]) => {
        setQuestions(qRes.questions);
        setHistory(qRes.history);
        setJobs(jRes.jobs);
      })
      .catch((err) => showToast(err.message || 'Failed to load interview prep.', 'error'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData(bookmarkedOnly);
  }, [bookmarkedOnly]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setGenerating(true);
    try {
      const res = await api.interviews.generateQuestions({
        targetJobId: targetJobId || null,
        category,
        difficulty,
        count: 4,
      });
      setQuestions((prev) => [...res.questions, ...prev]);
      if (res.questions[0]) setExpandedId(res.questions[0].id);
      showToast(`Generated ${res.questions.length} grounded question(s).`, 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to generate questions.', 'error');
    } finally {
      setGenerating(false);
    }
  };

  const handleBookmark = async (q: InterviewQuestion) => {
    try {
      const res = await api.interviews.toggleBookmark(q.id, !q.bookmarked);
      setQuestions((prev) => prev.map((item) => (item.id === q.id ? res.question : item)));
    } catch {
      showToast('Failed to update bookmark.', 'error');
    }
  };

  const handleEvaluate = async (qId: string) => {
    const answer = (answerDrafts[qId] || '').trim();
    if (answer.length < 10) {
      showToast('Please write a fuller answer (10+ characters) for evaluation.', 'error');
      return;
    }
    setEvaluatingId(qId);
    try {
      const res = await api.interviews.evaluateAnswer(qId, answer);
      setHistory((prev) => [res.entry, ...prev]);
      showToast(`Evaluated! Score: ${res.entry.evaluation.overallScore}/100`, 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Evaluation failed.', 'error');
    } finally {
      setEvaluatingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">AI Interview Preparation</h1>
        <p className="mt-1 text-sm text-slate-500">
          Generate questions grounded in your actual projects, skills, and target job descriptions, then practice and get structured answer feedback.
        </p>
      </div>

      {/* Generator Bar */}
      <form
        onSubmit={handleGenerate}
        className="bg-white rounded-xl border border-slate-200 p-5 grid grid-cols-1 md:grid-cols-4 gap-3 items-end"
      >
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Target Job Context</label>
          <select
            value={targetJobId}
            onChange={(e) => setTargetJobId(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="">General Profile Context</option>
            {jobs.map((j) => (
              <option key={j.id} value={j.id}>
                {j.title} {j.company ? `(${j.company})` : ''}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as InterviewCategory)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            {CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Difficulty</label>
          <select
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value as DifficultyLevel)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="beginner">Beginner</option>
            <option value="intermediate">Intermediate</option>
            <option value="advanced">Advanced</option>
          </select>
        </div>

        <button
          type="submit"
          disabled={generating}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
        >
          <Sparkles className="h-4 w-4" />
          <span>{generating ? 'Generating...' : 'Generate Questions'}</span>
        </button>
      </form>

      {/* Filter Bar */}
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold text-slate-700">
          Questions ({questions.length})
        </p>
        <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={bookmarkedOnly}
            onChange={(e) => setBookmarkedOnly(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-indigo-600"
          />
          <span>Show Bookmarked Revision List Only</span>
        </label>
      </div>

      {loading ? (
        <div className="h-40 bg-slate-200 rounded-xl animate-pulse" />
      ) : questions.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center">
          <MessageSquare className="h-10 w-10 text-slate-300 mx-auto mb-3" />
          <h2 className="text-base font-semibold text-slate-900">No interview questions yet</h2>
          <p className="mt-1 text-sm text-slate-500">
            Select a category and click &ldquo;Generate Questions&rdquo; above to begin practicing.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {questions.map((q) => {
            const isOpen = expandedId === q.id;
            const latestEval = history.find((h) => h.questionId === q.id);

            return (
              <div key={q.id} className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div
                    className="flex-1 cursor-pointer"
                    onClick={() => setExpandedId(isOpen ? null : q.id)}
                  >
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[11px] font-semibold uppercase">
                        {q.category.replace('_', ' ')}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[11px] font-medium capitalize">
                        {q.difficulty}
                      </span>
                      <span className="text-[11px] text-slate-500">{q.sourceContext}</span>
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900">{q.question}</h3>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleBookmark(q)}
                      aria-label="Bookmark question"
                      className={`p-1.5 rounded-lg ${
                        q.bookmarked
                          ? 'text-amber-600 bg-amber-50'
                          : 'text-slate-400 hover:bg-slate-100'
                      }`}
                    >
                      <Bookmark className="h-4 w-4" fill={q.bookmarked ? 'currentColor' : 'none'} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setExpandedId(isOpen ? null : q.id)}
                      aria-label="Toggle details"
                      className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
                    >
                      {isOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                {isOpen && (
                  <div className="pt-3 border-t border-slate-100 space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                      <div className="rounded-lg bg-slate-50 p-3 border border-slate-200">
                        <p className="font-semibold text-slate-700 mb-1">Recommended Framework</p>
                        <p className="text-slate-600">{q.framework}</p>
                        <p className="font-semibold text-slate-700 mt-2 mb-1">What Interviewers Evaluate</p>
                        <p className="text-slate-600">{q.evaluating}</p>
                      </div>
                      <div className="rounded-lg bg-indigo-50/50 p-3 border border-indigo-200">
                        <p className="font-semibold text-indigo-800 mb-1">Answer Guide</p>
                        <p className="text-slate-700">{q.sampleAnswer}</p>
                        {q.followUpQuestions.length > 0 && (
                          <>
                            <p className="font-semibold text-indigo-800 mt-2 mb-1">Likely Follow-ups</p>
                            <ul className="list-disc list-inside text-slate-700 space-y-0.5">
                              {q.followUpQuestions.map((f, i) => (
                                <li key={i}>{f}</li>
                              ))}
                            </ul>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Practice Answer Submission */}
                    <div className="space-y-2">
                      <label className="block text-xs font-semibold text-slate-700">
                        Practice Your Answer
                      </label>
                      <textarea
                        rows={4}
                        value={answerDrafts[q.id] || ''}
                        onChange={(e) =>
                          setAnswerDrafts((prev) => ({ ...prev, [q.id]: e.target.value }))
                        }
                        placeholder="Write your response here to receive structured feedback..."
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                      <button
                        type="button"
                        disabled={evaluatingId === q.id}
                        onClick={() => handleEvaluate(q.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                      >
                        <Send className="h-3.5 w-3.5" />
                        <span>{evaluatingId === q.id ? 'Evaluating...' : 'Submit & Evaluate Answer'}</span>
                      </button>
                    </div>

                    {latestEval && (
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-2 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-slate-900">
                            Latest Evaluation Score: {latestEval.evaluation.overallScore}/100
                          </span>
                          <span className="text-slate-500">
                            Relevance {latestEval.evaluation.criteria.relevance}/10 · Clarity{' '}
                            {latestEval.evaluation.criteria.clarity}/10 · Structure{' '}
                            {latestEval.evaluation.criteria.structure}/10
                          </span>
                        </div>
                        {latestEval.evaluation.strengths.length > 0 && (
                          <p className="text-emerald-800">
                            <strong>Strengths:</strong> {latestEval.evaluation.strengths.join(' ')}
                          </p>
                        )}
                        {latestEval.evaluation.missingPoints.length > 0 && (
                          <p className="text-amber-800">
                            <strong>Missing / To Improve:</strong>{' '}
                            {latestEval.evaluation.missingPoints.join(' ')}
                          </p>
                        )}
                        <p className="text-slate-700">
                          <strong>Suggestion:</strong> {latestEval.evaluation.improvedAnswerSuggestion}
                        </p>
                        <p className="text-[11px] text-slate-500 italic">
                          {latestEval.evaluation.disclaimer}
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
