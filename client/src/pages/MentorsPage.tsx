import { useEffect, useState } from 'react';
import { Users, Calendar, ShieldAlert, Plus } from 'lucide-react';
import { api, ApiError } from '../api/client';
import { useToast } from '../context/ToastContext';

export function MentorsPage() {
  const { showToast } = useToast();
  const [mentors, setMentors] = useState<any[]>([]);
  const [sessions, setSessions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [showReg, setShowReg] = useState(false);
  const [name, setName] = useState('');
  const [industry, setIndustry] = useState('Technology');
  const [currentRole, setCurrentRole] = useState('');
  const [expertise, setExpertise] = useState('');
  const [intro, setIntro] = useState('');

  const [bookingMentorId, setBookingMentorId] = useState<string | null>(null);
  const [topic, setTopic] = useState('Resume Review & Career Guidance');
  const [scheduledAt, setScheduledAt] = useState('');
  const [questions, setQuestions] = useState('');

  const loadMentors = () => {
    setLoading(true);
    api.ecosystem
      .mentors()
      .then((res) => {
        setMentors(res.mentors);
        setSessions(res.sessions);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadMentors();
  }, []);

  const handleRegisterMentor = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.ecosystem.registerMentor({
        name,
        industry,
        currentRole,
        expertise: expertise.split(',').map((s) => s.trim()).filter(Boolean),
        yearsExperience: 3,
        intro,
        topics: ['Career Guidance', 'Resume Review'],
        languages: ['English'],
      });
      setShowReg(false);
      showToast('Mentor profile created (pending verification).', 'success');
      loadMentors();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to register mentor.', 'error');
    }
  };

  const handleBookSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookingMentorId) return;
    try {
      await api.ecosystem.requestSession({
        mentorId: bookingMentorId,
        topic,
        scheduledAt,
        questions,
      });
      setBookingMentorId(null);
      setQuestions('');
      showToast('Mentoring session requested!', 'success');
      loadMentors();
    } catch {
      showToast('Failed to request session.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <Users className="h-6 w-6 text-indigo-600" />
            Career Mentor Network
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Connect with mentors for resume reviews, interview prep, and career transitions. Unverified profiles are clearly labeled.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowReg((s) => !s)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
        >
          <Plus className="h-3.5 w-3.5" />
          Become a Mentor
        </button>
      </div>

      {showReg && (
        <form
          onSubmit={handleRegisterMentor}
          className="bg-white rounded-xl border border-slate-200 p-5 space-y-3"
        >
          <h2 className="text-sm font-bold text-slate-900">Create Mentor Profile</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Full Name *"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="text"
              required
              value={currentRole}
              onChange={(e) => setCurrentRole(e.target.value)}
              placeholder="Current Role (e.g., Senior Data Engineer) *"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="text"
              required
              value={industry}
              onChange={(e) => setIndustry(e.target.value)}
              placeholder="Industry *"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="text"
              required
              value={expertise}
              onChange={(e) => setExpertise(e.target.value)}
              placeholder="Expertise (comma-separated, e.g., SQL, System Design) *"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <textarea
            rows={3}
            required
            value={intro}
            onChange={(e) => setIntro(e.target.value)}
            placeholder="Brief professional introduction (min 10 chars)..."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            Submit Mentor Profile
          </button>
        </form>
      )}

      {bookingMentorId && (
        <form
          onSubmit={handleBookSession}
          className="bg-white rounded-xl border border-indigo-200 p-5 space-y-3"
        >
          <h2 className="text-sm font-bold text-slate-900">Request Mentoring Session</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              required
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="Session Topic"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="datetime-local"
              required
              value={scheduledAt}
              onChange={(e) => setScheduledAt(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <textarea
            rows={2}
            value={questions}
            onChange={(e) => setQuestions(e.target.value)}
            placeholder="Pre-meeting questions for the mentor..."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <div className="flex gap-2">
            <button
              type="submit"
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white"
            >
              Send Request
            </button>
            <button
              type="button"
              onClick={() => setBookingMentorId(null)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="h-32 bg-slate-200 rounded-xl animate-pulse" />
      ) : mentors.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center">
          <Users className="h-10 w-10 text-slate-300 mx-auto mb-3" />
          <p className="text-sm font-semibold text-slate-900">No mentors in pilot yet</p>
          <p className="text-xs text-slate-500 mt-1">
            Register as a mentor above to join the Careerly mentor pilot.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {mentors.map((m) => (
            <div key={m.id} className="bg-white rounded-xl border border-slate-200 p-5 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-slate-900">{m.name}</h3>
                  <p className="text-xs text-slate-600">
                    {m.currentRole} · {m.industry}
                  </p>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                    m.verificationStatus === 'verified'
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-amber-50 text-amber-800'
                  }`}
                >
                  {m.verificationStatus === 'verified' ? 'Verified' : 'Unverified Pilot'}
                </span>
              </div>
              <p className="text-xs text-slate-700">{m.intro}</p>
              <div className="flex flex-wrap gap-1.5">
                {m.expertise.map((e: string) => (
                  <span key={e} className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-xs">
                    {e}
                  </span>
                ))}
              </div>
              <div className="pt-2 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setBookingMentorId(m.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  <Calendar className="h-3.5 w-3.5" />
                  Request Session
                </button>
                <button
                  type="button"
                  onClick={() => api.ecosystem.reportMentor(m.id, 'Flagged for review')}
                  className="inline-flex items-center gap-1 text-[11px] text-rose-600 hover:underline"
                >
                  <ShieldAlert className="h-3 w-3" />
                  Report
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {sessions.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-2">
          <h2 className="text-sm font-bold text-slate-900">Your Mentoring Sessions</h2>
          {sessions.map((s) => (
            <div key={s.id} className="text-xs flex items-center justify-between border-b border-slate-100 py-2">
              <div>
                <p className="font-semibold text-slate-900">
                  {s.topic} with {s.mentorName}
                </p>
                <p className="text-slate-500">Scheduled: {s.scheduledAt}</p>
              </div>
              <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-semibold capitalize">
                {s.status}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
