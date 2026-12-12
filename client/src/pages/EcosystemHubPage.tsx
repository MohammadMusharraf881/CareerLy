import { useEffect, useState } from 'react';
import { GraduationCap, Building, Globe2, ShieldCheck } from 'lucide-react';
import { api, ApiError } from '../api/client';
import { useToast } from '../context/ToastContext';
import { ErrorStateCard, LoadingSkeleton } from '../components/ui/StateBanner';

export function EcosystemHubPage() {
  const { showToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [institutions, setInstitutions] = useState<any[]>([]);
  const [employerJobs, setEmployerJobs] = useState<any[]>([]);
  const [settings, setSettings] = useState<any>(null);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);

  const [instName, setInstName] = useState('');
  const [instCity, setInstCity] = useState('');
  const [inviteCode, setInviteCode] = useState('');

  const [empCompany, setEmpCompany] = useState('');
  const [empIndustry, setEmpIndustry] = useState('Technology');
  const [empEmail, setEmpEmail] = useState('');
  const [empDesc, setEmpDesc] = useState('');

  const loadAll = () => {
    setLoading(true);
    setLoadError('');
    Promise.all([
      api.ecosystem.institutions(),
      api.ecosystem.employerJobs(),
      api.ecosystem.getSettings(),
    ])
      .then(([iRes, eRes, sRes]) => {
        setInstitutions(iRes.institutions);
        setEmployerJobs(eRes.jobs);
        setSettings(sRes.settings);
        setAuditLogs(sRes.auditLogs);
      })
      .catch((err) => {
        const msg = err instanceof ApiError ? err.message : 'Failed to load ecosystem hub.';
        setLoadError(msg);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleCreateInst = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.ecosystem.createInstitution({
        name: instName,
        city: instCity,
        departments: ['Computer Science', 'Information Technology'],
      });
      setInstName('');
      setInstCity('');
      showToast('Institution created! Share your invite code with students.', 'success');
      loadAll();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to create institution.', 'error');
    }
  };

  const handleJoinInst = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.ecosystem.joinInstitution({
        inviteCode,
        department: 'Computer Science',
        shareProfileConsent: true,
      });
      setInviteCode('');
      showToast('Joined institution with your explicit profile-sharing consent.', 'success');
      loadAll();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Invalid invite code.', 'error');
    }
  };

  const handleRegisterEmployer = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.ecosystem.registerEmployer({
        companyName: empCompany,
        industry: empIndustry,
        contactEmail: empEmail,
        description: empDesc,
      });
      showToast('Employer profile registered (unverified until reviewed).', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to register employer.', 'error');
    }
  };

  const handleUpdateSettings = async (patch: any) => {
    try {
      const res = await api.ecosystem.updateSettings(patch);
      setSettings(res.settings);
      showToast('Ecosystem preferences updated!', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to update settings.', 'error');
    }
  };

  if (loading) {
    return <LoadingSkeleton rows={3} />;
  }

  if (loadError) {
    return <ErrorStateCard message={loadError} onRetry={loadAll} />;
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Career Ecosystem, Institutions &amp; Governance
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Connect with college placement cells, authorized employer workflows, regional/language settings, and transparent platform plans.
        </p>
      </div>

      {/* Multilingual, International & Consent Controls */}
      {settings && (
        <section className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Globe2 className="h-5 w-5 text-indigo-600" />
            <h2 className="text-base font-bold text-slate-900">
              Language, Market &amp; Candidate Discovery Consent
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Preferred Language</label>
              <select
                value={settings.preferredLanguage}
                onChange={(e) => handleUpdateSettings({ preferredLanguage: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="en">English (Default)</option>
                <option value="hi">Hindi (हिन्दी)</option>
                <option value="ta">Tamil (தமிழ்)</option>
                <option value="te">Telugu (తెలుగు)</option>
                <option value="bn">Bengali (বাংলা)</option>
                <option value="mr">Marathi (मराठी)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Target Market</label>
              <select
                value={settings.country}
                onChange={(e) =>
                  handleUpdateSettings({
                    country: e.target.value,
                    currency: e.target.value === 'India' ? 'INR' : 'USD',
                  })
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="India">India (INR / LPA)</option>
                <option value="United States">United States (USD)</option>
                <option value="United Kingdom">United Kingdom (GBP)</option>
                <option value="Singapore">Singapore (SGD)</option>
                <option value="Germany">Germany (EUR)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Plan Tier</label>
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-800 capitalize">
                {settings.planTier} Plan (No hidden fees or placement guarantees)
              </div>
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={settings.candidateDiscoveryConsent}
              onChange={(e) =>
                handleUpdateSettings({ candidateDiscoveryConsent: e.target.checked })
              }
              className="h-4 w-4 rounded text-indigo-600"
            />
            <span>
              Allow verified/registered employers to discover my skill summary (private interview answers and analytics are never shared).
            </span>
          </label>
        </section>
      )}

      {/* College & University Career Management */}
      <section className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
        <div className="flex items-center gap-2">
          <GraduationCap className="h-5 w-5 text-indigo-600" />
          <h2 className="text-base font-bold text-slate-900">College &amp; University Placement Cell</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <form onSubmit={handleCreateInst} className="rounded-lg border border-slate-200 p-4 space-y-2.5">
            <p className="text-xs font-bold text-slate-800">Register Institution (Placement Officer)</p>
            <input
              type="text"
              required
              value={instName}
              onChange={(e) => setInstName(e.target.value)}
              placeholder="College / University Name"
              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
            />
            <input
              type="text"
              value={instCity}
              onChange={(e) => setInstCity(e.target.value)}
              placeholder="City"
              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
            />
            <button
              type="submit"
              className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white"
            >
              Create Institution Cell
            </button>
          </form>

          <form onSubmit={handleJoinInst} className="rounded-lg border border-slate-200 p-4 space-y-2.5">
            <p className="text-xs font-bold text-slate-800">Join Institution (Student)</p>
            <input
              type="text"
              required
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value)}
              placeholder="Invite Code (e.g., CAMPUS-A1B2C3)"
              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
            />
            <button
              type="submit"
              className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white"
            >
              Join with Invite Code
            </button>
          </form>
        </div>

        {institutions.length > 0 && (
          <div className="space-y-2 pt-2">
            {institutions.map((i) => (
              <div key={i.id} className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs flex justify-between">
                <div>
                  <p className="font-bold text-slate-900">{i.name}</p>
                  <p className="text-slate-500">
                    Role: {i.memberRole} · Dept: {i.department}
                    {i.inviteCode ? ` · Invite Code: ${i.inviteCode}` : ''}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Employer Portal */}
      <section className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Building className="h-5 w-5 text-indigo-600" />
          <h2 className="text-base font-bold text-slate-900">Employer &amp; Recruiter Pilot</h2>
        </div>

        <form onSubmit={handleRegisterEmployer} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input
            type="text"
            required
            value={empCompany}
            onChange={(e) => setEmpCompany(e.target.value)}
            placeholder="Company Name *"
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="email"
            required
            value={empEmail}
            onChange={(e) => setEmpEmail(e.target.value)}
            placeholder="Official Contact Email *"
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="text"
            required
            value={empIndustry}
            onChange={(e) => setEmpIndustry(e.target.value)}
            placeholder="Industry *"
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="text"
            required
            value={empDesc}
            onChange={(e) => setEmpDesc(e.target.value)}
            placeholder="Brief Company Description (10+ chars) *"
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="sm:col-span-2 w-fit rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white"
          >
            Register Employer Profile
          </button>
        </form>

        {employerJobs.length > 0 && (
          <div className="text-xs space-y-2 pt-2">
            <p className="font-semibold text-slate-700">Open Employer Listings ({employerJobs.length})</p>
            {employerJobs.map((j) => (
              <div key={j.id} className="rounded border border-slate-200 p-3 flex justify-between items-center">
                <span>
                  <strong>{j.title}</strong> at {j.company_name} ({j.location})
                </span>
                <button
                  type="button"
                  onClick={() =>
                    api.ecosystem
                      .applyEmployerJob(j.id)
                      .then(() => showToast('Application submitted!', 'success'))
                  }
                  className="rounded bg-indigo-600 px-3 py-1 text-white font-semibold"
                >
                  Apply
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Governance & Audit Logs */}
      {auditLogs.length > 0 && (
        <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-indigo-600" />
            <h2 className="text-sm font-bold text-slate-900">Recent Access Audit Log</h2>
          </div>
          <ul className="text-xs text-slate-600 space-y-1">
            {auditLogs.map((l) => (
              <li key={l.id}>
                [{l.action}] {l.detail} ({new Date(l.created_at).toLocaleString('en-IN')})
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
