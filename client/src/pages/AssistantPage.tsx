import { useEffect, useState } from 'react';
import { Bot, Send, Trash2 } from 'lucide-react';
import { api, ApiError } from '../api/client';
import { useToast } from '../context/ToastContext';
import type { AssistantMessage } from '../types';
import { ConfirmModal } from '../components/ui/ConfirmModal';
import { ErrorStateCard } from '../components/ui/StateBanner';

const QUICK_PROMPTS = [
  'What should I prepare today?',
  'Which skill gaps are still unresolved?',
  'Generate interview questions based on my project',
  'Why did I perform poorly in my last assessment?',
  'Give me five SQL questions based on my target role',
  'Have I improved in my preparation?',
];

export function AssistantPage() {
  const { showToast } = useToast();
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [sending, setSending] = useState(false);
  const [clearModalOpen, setClearModalOpen] = useState(false);
  const [clearing, setClearing] = useState(false);

  const loadMessages = () => {
    setLoading(true);
    setLoadError('');
    api.prep
      .assistantMessages()
      .then((res) => setMessages(res.messages))
      .catch((err) => {
        const msg = err instanceof ApiError ? err.message : 'Failed to load assistant.';
        setLoadError(msg);
        showToast(msg, 'error');
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadMessages();
  }, []);

  const sendPrompt = async (text: string) => {
    if (text.trim().length < 2) return;
    setSending(true);
    try {
      const res = await api.prep.askAssistant(text.trim());
      setMessages((prev) => [...prev, ...res.messages]);
      setPrompt('');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to reach assistant.', 'error');
    } finally {
      setSending(false);
    }
  };

  const handleClear = async () => {
    setClearing(true);
    try {
      await api.prep.clearAssistant();
      setMessages([]);
      setClearModalOpen(false);
      showToast('Conversation cleared.', 'info');
    } catch {
      showToast('Failed to clear conversation.', 'error');
    } finally {
      setClearing(false);
    }
  };

  return (
    <div className="space-y-5 max-w-4xl">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Career Preparation Companion
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Ask questions grounded in your Career Snapshot, target jobs, skill evidence, roadmaps, and practice history.
          </p>
        </div>
        {messages.length > 0 && (
          <button
            type="button"
            onClick={() => setClearModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear Chat
          </button>
        )}
      </div>

      {/* Quick Prompts */}
      <div className="flex flex-wrap gap-2">
        {QUICK_PROMPTS.map((q) => (
          <button
            key={q}
            type="button"
            disabled={sending}
            onClick={() => sendPrompt(q)}
            className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-indigo-300 hover:bg-indigo-50 transition-colors"
          >
            {q}
          </button>
        ))}
      </div>

      {/* Chat Container */}
      <div className="bg-white rounded-xl border border-slate-200 flex flex-col min-h-[400px]">
        <div className="flex-1 p-5 space-y-4 overflow-y-auto max-h-[520px]">
          {loading ? (
            <p className="text-sm text-slate-500">Loading conversation...</p>
          ) : loadError ? (
            <ErrorStateCard message={loadError} onRetry={loadMessages} />
          ) : messages.length === 0 ? (
            <div className="text-center py-12">
              <Bot className="h-10 w-10 text-indigo-500 mx-auto mb-3" />
              <p className="text-sm font-semibold text-slate-900">
                Ask Careerly Assistant anything about your preparation
              </p>
              <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                Click one of the suggested prompts above or type your own question below.
              </p>
            </div>
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm whitespace-pre-line ${
                    m.role === 'user'
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 text-slate-900'
                  }`}
                >
                  {m.content}
                </div>
              </div>
            ))
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendPrompt(prompt);
          }}
          className="p-4 border-t border-slate-200 flex gap-2"
        >
          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Ask what to prepare today, which skill gaps remain, or request practice questions..."
            className="flex-1 rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={sending || prompt.trim().length < 2}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            <Send className="h-4 w-4" />
            <span>{sending ? 'Thinking...' : 'Ask'}</span>
          </button>
        </form>
      </div>

      <ConfirmModal
        open={clearModalOpen}
        title="Clear Conversation History?"
        description="This permanently clears your Career Companion chat history. Your profile, assessments, and roadmaps remain unaffected."
        confirmLabel="Clear Chat"
        busy={clearing}
        onConfirm={handleClear}
        onCancel={() => setClearModalOpen(false)}
      />
    </div>
  );
}
