import { useEffect, useRef, useState } from 'react';
import { Play, Send, CheckCircle2, Clock, Flag, Mic, MicOff, Volume2, VolumeX } from 'lucide-react';
import { api, ApiError } from '../api/client';
import { useToast } from '../context/ToastContext';
import type { InterviewCategory, MockInterviewSession, TargetJob } from '../types';

const MOCK_CATEGORIES: Array<{ value: InterviewCategory; label: string }> = [
  { value: 'technical', label: 'Technical' },
  { value: 'behavioral', label: 'Behavioral (STAR)' },
  { value: 'project', label: 'Project Deep-Dive' },
  { value: 'hr', label: 'HR Screening' },
  { value: 'role_specific', label: 'Role-Specific' },
];

export function MockInterviewPage() {
  const { showToast } = useToast();
  const [sessions, setSessions] = useState<MockInterviewSession[]>([]);
  const [activeSession, setActiveSession] = useState<MockInterviewSession | null>(null);
  const [jobs, setJobs] = useState<TargetJob[]>([]);
  const [loading, setLoading] = useState(true);

  // Setup state
  const [targetJobId, setTargetJobId] = useState('');
  const [roleTitle, setRoleTitle] = useState('');
  const [selectedCats, setSelectedCats] = useState<InterviewCategory[]>(['technical', 'behavioral']);
  const [timeLimitMinutes, setTimeLimitMinutes] = useState<number>(15);
  const [starting, setStarting] = useState(false);

  // Active turn state
  const [answer, setAnswer] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [recordingVoice, setRecordingVoice] = useState(false);
  const [usedVoiceMode, setUsedVoiceMode] = useState(false);
  const [ttsEnabled, setTtsEnabled] = useState(false);
  const voiceStartRef = useRef<number | null>(null);
  const recognitionRef = useRef<any>(null);

  const speakText = (text: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'en-IN';
    utter.rate = 1;
    window.speechSynthesis.speak(utter);
  };

  useEffect(() => {
    if (!ttsEnabled || !activeSession || activeSession.status !== 'in_progress') return;
    const lastTurn = activeSession.turns[activeSession.turns.length - 1];
    if (lastTurn && !lastTurn.userAnswer) {
      speakText(lastTurn.question);
    }
  }, [activeSession?.turns.length, ttsEnabled]);

  useEffect(() => {
    Promise.all([api.interviews.listMockSessions(), api.jobs.list()])
      .then(([mRes, jRes]) => {
        setSessions(mRes.sessions);
        setJobs(jRes.jobs);
        const inProg = mRes.sessions.find((s) => s.status === 'in_progress');
        if (inProg) setActiveSession(inProg);
      })
      .catch((err) => showToast(err.message || 'Failed to load mock interviews.', 'error'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!activeSession || activeSession.status !== 'in_progress' || !activeSession.timeLimitMinutes) {
      setSecondsLeft(null);
      return;
    }
    setSecondsLeft(activeSession.timeLimitMinutes * 60);
  }, [activeSession?.id, activeSession?.status]);

  useEffect(() => {
    if (secondsLeft === null || secondsLeft <= 0) return;
    const id = setInterval(() => setSecondsLeft((s) => (s !== null && s > 0 ? s - 1 : 0)), 1000);
    return () => clearInterval(id);
  }, [secondsLeft]);

  const toggleCat = (cat: InterviewCategory) => {
    setSelectedCats((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const handleStart = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedCats.length === 0) {
      showToast('Select at least one interview category.', 'error');
      return;
    }
    setStarting(true);
    try {
      const res = await api.interviews.startMock({
        targetJobId: targetJobId || null,
        roleTitle: roleTitle.trim() || undefined,
        categories: selectedCats,
        timeLimitMinutes: timeLimitMinutes > 0 ? timeLimitMinutes : null,
      });
      setActiveSession(res.session);
      setSessions((prev) => [res.session, ...prev]);
      setAnswer('');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to start mock interview.', 'error');
    } finally {
      setStarting(false);
    }
  };

  const toggleVoiceRecording = () => {
    if (recordingVoice) {
      recognitionRef.current?.stop();
      setRecordingVoice(false);
      return;
    }

    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      showToast(
        'Voice recognition is not supported in this browser. You can type your response or enable Voice Mode.',
        'info'
      );
      return;
    }

    const rec = new SpeechRecognition();
    rec.lang = 'en-IN';
    rec.continuous = true;
    rec.interimResults = false;
    rec.onresult = (event: any) => {
      const transcript = Array.from(event.results)
        .map((r: any) => r[0].transcript)
        .join(' ');
      setAnswer((prev) => `${prev ? `${prev} ` : ''}${transcript}`.trim());
    };
    rec.onerror = () => {
      setRecordingVoice(false);
    };
    rec.onend = () => {
      setRecordingVoice(false);
    };

    voiceStartRef.current = Date.now();
    setUsedVoiceMode(true);
    setRecordingVoice(true);
    recognitionRef.current = rec;
    rec.start();
  };

  const handleAnswerTurn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSession || answer.trim().length < 5) {
      showToast('Please write a complete answer before submitting.', 'error');
      return;
    }
    if (recordingVoice) {
      recognitionRef.current?.stop();
      setRecordingVoice(false);
    }
    const durationSeconds =
      voiceStartRef.current !== null
        ? Math.round((Date.now() - voiceStartRef.current) / 1000)
        : undefined;

    setSubmitting(true);
    try {
      const res = await api.interviews.answerMockTurn(
        activeSession.id,
        answer.trim(),
        usedVoiceMode ? { isVoiceMode: true, durationSeconds } : undefined
      );
      setActiveSession(res.session);
      setSessions((prev) => prev.map((s) => (s.id === res.session.id ? res.session : s)));
      setAnswer('');
      setUsedVoiceMode(false);
      voiceStartRef.current = null;
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to submit answer.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleFinishEarly = async () => {
    if (!activeSession) return;
    try {
      const res = await api.interviews.finishMock(activeSession.id);
      setActiveSession(res.session);
      setSessions((prev) => prev.map((s) => (s.id === res.session.id ? res.session : s)));
      showToast('Mock interview completed!', 'success');
    } catch {
      showToast('Failed to complete session.', 'error');
    }
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Interactive Text-Based Mock Interview
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Practice a multi-turn interview with contextual follow-up questions, criteria-based feedback, and session summaries.
        </p>
      </div>

      {/* Start New Session */}
      {(!activeSession || activeSession.status === 'completed') && (
        <form
          onSubmit={handleStart}
          className="bg-white rounded-xl border border-slate-200 p-6 space-y-4"
        >
          <h2 className="text-base font-semibold text-slate-900">Start a New Mock Interview</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Target Job</label>
              <select
                value={targetJobId}
                onChange={(e) => setTargetJobId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">Custom Role</option>
                {jobs.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.title} {j.company ? `(${j.company})` : ''}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Role Title (if custom)
              </label>
              <input
                type="text"
                value={roleTitle}
                onChange={(e) => setRoleTitle(e.target.value)}
                placeholder="e.g., Backend Developer"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Optional Time Limit (minutes)
              </label>
              <input
                type="number"
                min={0}
                max={60}
                value={timeLimitMinutes}
                onChange={(e) => setTimeLimitMinutes(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <p className="text-xs font-medium text-slate-700 mb-2">Interview Categories</p>
            <div className="flex flex-wrap gap-2">
              {MOCK_CATEGORIES.map((c) => {
                const active = selectedCats.includes(c.value);
                return (
                  <button
                    key={c.value}
                    type="button"
                    onClick={() => toggleCat(c.value)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold border transition-colors ${
                      active
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {c.label}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="submit"
            disabled={starting}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            <Play className="h-4 w-4" />
            <span>{starting ? 'Starting...' : 'Begin Mock Interview'}</span>
          </button>
        </form>
      )}

      {/* Active Interview Session */}
      {activeSession && (
        <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Mock Interview: {activeSession.roleTitle}
              </h2>
              <p className="text-xs text-slate-500">
                Status: <strong className="capitalize">{activeSession.status.replace('_', ' ')}</strong> ·
                Turn {activeSession.turns.length} of 5
              </p>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  const next = !ttsEnabled;
                  setTtsEnabled(next);
                  if (!next && 'speechSynthesis' in window) window.speechSynthesis.cancel();
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                  ttsEnabled
                    ? 'border-indigo-300 bg-indigo-50 text-indigo-700'
                    : 'border-slate-300 bg-white text-slate-600'
                }`}
              >
                {ttsEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                <span>{ttsEnabled ? 'Voice Qs On' : 'Voice Qs Off'}</span>
              </button>
              {secondsLeft !== null && activeSession.status === 'in_progress' && (
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700">
                  <Clock className="h-3.5 w-3.5" />
                  {formatTimer(secondsLeft)}
                </span>
              )}
              {activeSession.status === 'in_progress' && (
                <button
                  type="button"
                  onClick={handleFinishEarly}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Flag className="h-3.5 w-3.5" />
                  Finish Session
                </button>
              )}
            </div>
          </div>

          {/* Turns */}
          <div className="space-y-4">
            {activeSession.turns.map((turn, idx) => (
              <div key={turn.id} className="space-y-2">
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-indigo-600 mb-1">
                    Question {idx + 1} · {turn.category.replace('_', ' ')}
                    {turn.isFollowUp ? ' (Follow-up)' : ''}
                  </p>
                  <p className="text-sm font-medium text-slate-900">{turn.question}</p>
                </div>

                {turn.userAnswer && (
                  <div className="rounded-xl bg-indigo-50/40 border border-indigo-200 p-4 ml-4 space-y-2">
                    <p className="text-xs font-semibold text-slate-700">Your Answer</p>
                    <p className="text-sm text-slate-800 whitespace-pre-line">{turn.userAnswer}</p>
                    {turn.evaluation && (
                      <div className="pt-2 border-t border-indigo-200/70 text-xs space-y-1">
                        <p className="font-bold text-indigo-900">
                          Turn Score: {turn.evaluation.overallScore}/100
                        </p>
                        {turn.evaluation.missingPoints.length > 0 && (
                          <p className="text-amber-800">
                            <strong>Feedback:</strong> {turn.evaluation.missingPoints.join(' ')}
                          </p>
                        )}
                        {(turn.evaluation as any).speechFeedback && (
                          <div className="mt-1.5 rounded bg-white/80 border border-indigo-200 p-2 text-[11px] text-slate-700 space-y-0.5">
                            <p>
                              <strong>Speech Delivery:</strong>{' '}
                              {(turn.evaluation as any).speechFeedback.paceFeedback}{' '}
                              {(turn.evaluation as any).speechFeedback.fillerFeedback}
                            </p>
                            <p className="text-slate-400 italic">
                              {(turn.evaluation as any).speechFeedback.biometricDisclaimer}
                            </p>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Answer Input */}
          {activeSession.status === 'in_progress' && (
            <form onSubmit={handleAnswerTurn} className="space-y-3 pt-2 border-t border-slate-100">
              <textarea
                rows={4}
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
                placeholder="Type your response here..."
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm"
              />
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  <Send className="h-4 w-4" />
                  <span>{submitting ? 'Evaluating...' : 'Submit Answer'}</span>
                </button>
                <button
                  type="button"
                  onClick={toggleVoiceRecording}
                  className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-semibold ${
                    recordingVoice
                      ? 'border-rose-300 bg-rose-50 text-rose-700'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {recordingVoice ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                  <span>{recordingVoice ? 'Stop Voice Capture' : 'Speak Answer (Voice)'}</span>
                </button>
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={usedVoiceMode}
                    onChange={(e) => setUsedVoiceMode(e.target.checked)}
                    className="rounded text-indigo-600"
                  />
                  Include speech clarity &amp; filler check
                </label>
              </div>
            </form>
          )}

          {/* Session Summary */}
          {activeSession.summary && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-5 space-y-3">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                <h3 className="text-base font-bold text-slate-900">
                  Session Summary — Average Score: {activeSession.summary.averageScore}/100
                </h3>
              </div>
              {activeSession.summary.strengths.length > 0 && (
                <div className="text-xs">
                  <p className="font-semibold text-emerald-800">Observed Strengths:</p>
                  <ul className="list-disc list-inside text-slate-700">
                    {activeSession.summary.strengths.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ul>
                </div>
              )}
              {activeSession.summary.recurringWeaknesses.length > 0 && (
                <div className="text-xs">
                  <p className="font-semibold text-amber-800">Recurring Areas to Improve:</p>
                  <ul className="list-disc list-inside text-slate-700">
                    {activeSession.summary.recurringWeaknesses.map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}
              <p className="text-[11px] text-slate-500 italic">{activeSession.summary.disclaimer}</p>
            </div>
          )}
        </div>
      )}

      {/* History */}
      {!loading && sessions.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">Past Mock Interviews</h3>
          <div className="divide-y divide-slate-100">
            {sessions.map((s) => (
              <div
                key={s.id}
                onClick={() => setActiveSession(s)}
                className="py-2.5 flex items-center justify-between cursor-pointer hover:bg-slate-50 px-2 rounded-lg"
              >
                <div>
                  <p className="text-sm font-medium text-slate-900">{s.roleTitle}</p>
                  <p className="text-xs text-slate-500">
                    {new Date(s.createdAt).toLocaleDateString('en-IN')} · {s.turns.length} turn(s)
                  </p>
                </div>
                <span className="text-xs font-semibold text-indigo-700">
                  {s.summary ? `${s.summary.averageScore}/100` : 'In Progress'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
