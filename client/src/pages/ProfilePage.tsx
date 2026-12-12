import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Edit3,
  Mail,
  Phone,
  MapPin,
  Linkedin,
  Github,
  Globe,
  GraduationCap,
  Briefcase,
  Code2,
  FolderGit2,
  Award,
  Trophy,
  FileUp,
  AlertCircle,
} from 'lucide-react';
import { api, ApiError } from '../api/client';
import { useToast } from '../context/ToastContext';
import { CareerProfileEditor } from '../components/CareerProfileEditor';
import {
  CAREER_STAGE_LABELS,
  type CareerProfileData,
  type ConsolidatedSkillOverview,
  type StoredCareerProfile,
} from '../types';

export function ProfilePage() {
  const { showToast } = useToast();
  const [profile, setProfile] = useState<StoredCareerProfile | null>(null);
  const [skillEvidence, setSkillEvidence] = useState<ConsolidatedSkillOverview[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const loadProfile = async () => {
    setLoading(true);
    try {
      const [res, evRes] = await Promise.all([
        api.profile.get(),
        api.intelligence.skills().catch(() => ({ skills: [] as ConsolidatedSkillOverview[] })),
      ]);
      setProfile(res.profile);
      setSkillEvidence(evRes.skills);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load career profile.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProfile();
  }, []);

  const handleSave = async (updated: CareerProfileData) => {
    setSaving(true);
    try {
      const res = await api.profile.save(updated, false);
      setProfile(res.profile);
      setEditing(false);
      api.intelligence
        .skills()
        .then((ev) => setSkillEvidence(ev.skills))
        .catch(() => {});
      showToast('Career profile updated!', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to save career profile.', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-8 bg-slate-200 rounded w-56" />
        <div className="h-40 bg-slate-200 rounded-xl" />
        <div className="h-40 bg-slate-200 rounded-xl" />
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-rose-800 flex items-center gap-3">
        <AlertCircle className="h-5 w-5 shrink-0" />
        <span>{error || 'Unable to load career profile.'}</span>
      </div>
    );
  }

  if (editing) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Edit Career Profile</h1>
            <p className="mt-1 text-sm text-slate-500">
              Update any section independently without re-uploading a resume.
            </p>
          </div>
        </div>
        <CareerProfileEditor
          initialProfile={profile}
          mode="edit"
          saving={saving}
          onSave={handleSave}
          onCancel={() => setEditing(false)}
        />
      </div>
    );
  }

  const allSkills = [
    ...profile.skills.languages,
    ...profile.skills.frameworks,
    ...profile.skills.databases,
    ...profile.skills.analyticalTools,
    ...profile.skills.technical,
    ...profile.skills.soft,
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">My Career Profile</h1>
          <p className="mt-1 text-sm text-slate-500">
            {CAREER_STAGE_LABELS[profile.careerStage]} &middot; {profile.completion.percentage}% complete
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <Link
            to="/resume"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <FileUp className="h-4 w-4" />
            <span>Upload / Replace Resume</span>
          </Link>
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            <Edit3 className="h-4 w-4" />
            <span>Edit Profile</span>
          </button>
        </div>
      </div>

      {/* Personal Information */}
      <section className="bg-white rounded-xl border border-slate-200 p-6">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900">
              {profile.personalInfo.fullName || 'Name not added'}
            </h2>
            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-600">
              {profile.personalInfo.email && (
                <span className="inline-flex items-center gap-1.5">
                  <Mail className="h-4 w-4 text-slate-400" />
                  {profile.personalInfo.email}
                </span>
              )}
              {profile.personalInfo.phone && (
                <span className="inline-flex items-center gap-1.5">
                  <Phone className="h-4 w-4 text-slate-400" />
                  {profile.personalInfo.phone}
                </span>
              )}
              {profile.personalInfo.location && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-4 w-4 text-slate-400" />
                  {profile.personalInfo.location}
                </span>
              )}
            </div>
            <div className="mt-3 flex flex-wrap gap-3 text-xs font-medium">
              {profile.personalInfo.linkedinUrl && (
                <a
                  href={profile.personalInfo.linkedinUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-indigo-600 hover:underline"
                >
                  <Linkedin className="h-3.5 w-3.5" />
                  LinkedIn
                </a>
              )}
              {profile.personalInfo.githubUrl && (
                <a
                  href={profile.personalInfo.githubUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-indigo-600 hover:underline"
                >
                  <Github className="h-3.5 w-3.5" />
                  GitHub
                </a>
              )}
              {profile.personalInfo.portfolioUrl && (
                <a
                  href={profile.personalInfo.portfolioUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-indigo-600 hover:underline"
                >
                  <Globe className="h-3.5 w-3.5" />
                  Portfolio
                </a>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 self-start"
          >
            Edit section
          </button>
        </div>
      </section>

      {/* Professional Summary */}
      <section className="bg-white rounded-xl border border-slate-200 p-6">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-base font-semibold text-slate-900">Professional Summary</h2>
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
          >
            Edit
          </button>
        </div>
        {profile.professionalSummary.summary || profile.professionalSummary.careerObjective ? (
          <div className="space-y-2 text-sm text-slate-700 leading-relaxed">
            {profile.professionalSummary.summary && <p>{profile.professionalSummary.summary}</p>}
            {profile.professionalSummary.careerObjective && (
              <p className="text-slate-600">
                <span className="font-medium text-slate-800">Career Objective:</span>{' '}
                {profile.professionalSummary.careerObjective}
              </p>
            )}
          </div>
        ) : (
          <p className="text-sm text-slate-500">No professional summary added yet.</p>
        )}
      </section>

      {/* Work Experience */}
      <section className="bg-white rounded-xl border border-slate-200 p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Briefcase className="h-5 w-5 text-indigo-600" />
            <h2 className="text-base font-semibold text-slate-900">Work Experience</h2>
          </div>
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
          >
            Add / Edit
          </button>
        </div>

        {profile.workExperience.length === 0 ? (
          <p className="text-sm text-slate-500">No work experience recorded.</p>
        ) : (
          <div className="space-y-5">
            {profile.workExperience.map((exp) => (
              <div key={exp.id} className="border-l-2 border-indigo-200 pl-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900">
                    {exp.jobTitle || 'Role'} {exp.company ? `at ${exp.company}` : ''}
                  </h3>
                  <span className="text-xs text-slate-500">
                    {exp.startDate} {exp.startDate || exp.endDate ? '–' : ''}{' '}
                    {exp.isCurrent ? 'Present' : exp.endDate}
                  </span>
                </div>
                {exp.employmentType && (
                  <p className="text-xs text-indigo-700 font-medium mt-0.5">{exp.employmentType}</p>
                )}
                {exp.responsibilities.length > 0 && (
                  <ul className="mt-2 list-disc list-inside space-y-1 text-sm text-slate-700">
                    {exp.responsibilities.map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                )}
                {exp.achievements.length > 0 && (
                  <ul className="mt-2 list-disc list-inside space-y-1 text-sm text-emerald-800">
                    {exp.achievements.map((a, i) => (
                      <li key={i}>{a}</li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Education */}
      <section className="bg-white rounded-xl border border-slate-200 p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <GraduationCap className="h-5 w-5 text-indigo-600" />
            <h2 className="text-base font-semibold text-slate-900">Education</h2>
          </div>
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
          >
            Add / Edit
          </button>
        </div>

        {profile.education.length === 0 ? (
          <p className="text-sm text-slate-500">No education records added yet.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {profile.education.map((edu) => (
              <div key={edu.id} className="rounded-lg border border-slate-200 p-4 bg-slate-50/40">
                <h3 className="text-sm font-semibold text-slate-900">
                  {edu.degree}
                  {edu.specialization ? ` in ${edu.specialization}` : ''}
                </h3>
                <p className="text-sm text-slate-700 mt-0.5">{edu.institution}</p>
                <div className="mt-2 flex flex-wrap gap-3 text-xs text-slate-500">
                  {(edu.startYear || edu.graduationYear) && (
                    <span>
                      {edu.startYear}
                      {edu.startYear && edu.graduationYear ? ' – ' : ''}
                      {edu.graduationYear}
                    </span>
                  )}
                  {edu.grade && <span className="font-medium text-slate-700">Grade: {edu.grade}</span>}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Skills */}
      <section className="bg-white rounded-xl border border-slate-200 p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Code2 className="h-5 w-5 text-indigo-600" />
            <h2 className="text-base font-semibold text-slate-900">Skills</h2>
          </div>
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
          >
            Add / Edit
          </button>
        </div>

        {allSkills.length === 0 ? (
          <p className="text-sm text-slate-500">No skills added yet.</p>
        ) : (
          <div className="space-y-4">
            {skillEvidence.length > 0 && (
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs text-slate-600 flex flex-wrap items-center gap-3">
                <span className="font-semibold text-slate-800">Evidence Legend:</span>
                <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-medium">
                  Assessed (Quiz)
                </span>
                <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 font-medium">
                  Project / Work Proof
                </span>
                <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 font-medium">
                  Learning Only (Unverified)
                </span>
                <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
                  Claimed Only
                </span>
              </div>
            )}
            {(
              [
                ['Languages', profile.skills.languages],
                ['Frameworks & Tools', profile.skills.frameworks],
                ['Databases', profile.skills.databases],
                ['Data & Analytical Tools', profile.skills.analyticalTools],
                ['Technical Skills', profile.skills.technical],
                ['Soft Skills', profile.skills.soft],
              ] as const
            )
              .filter(([, list]) => list.length > 0)
              .map(([label, list]) => (
                <div key={label}>
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                    {label}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {list.map((skill) => {
                      const ev = skillEvidence.find(
                        (s) =>
                          s.displayName.toLowerCase() === skill.trim().toLowerCase() ||
                          s.normalizedSkill === skill.trim().toLowerCase()
                      );
                      let badgeLabel = 'Claimed only';
                      let badgeCls = 'text-slate-500';
                      if (ev?.assessed) {
                        badgeLabel = ev.needsReview
                          ? `Needs review (${ev.latestAssessmentAccuracy ?? 0}%)`
                          : `Assessed (${ev.latestAssessmentAccuracy ?? 0}%)`;
                        badgeCls = ev.needsReview ? 'text-amber-700 font-semibold' : 'text-indigo-700 font-semibold';
                      } else if (ev?.projectEvidenced) {
                        badgeLabel = 'Project proof';
                        badgeCls = 'text-emerald-700 font-semibold';
                      } else if (ev?.interviewObserved) {
                        badgeLabel = 'Interview observed';
                        badgeCls = 'text-indigo-600 font-semibold';
                      } else if (ev?.learningCompleted) {
                        badgeLabel = 'Learning completed (unverified)';
                        badgeCls = 'text-amber-700';
                      }

                      return (
                        <span
                          key={skill}
                          className="inline-flex items-center gap-1.5 rounded-md bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-800"
                        >
                          <span>{skill}</span>
                          {ev && <span className={`text-[10px] ${badgeCls}`}>· {badgeLabel}</span>}
                        </span>
                      );
                    })}
                  </div>
                </div>
              ))}
          </div>
        )}
      </section>

      {/* Projects */}
      <section className="bg-white rounded-xl border border-slate-200 p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <FolderGit2 className="h-5 w-5 text-indigo-600" />
            <h2 className="text-base font-semibold text-slate-900">Projects</h2>
          </div>
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
          >
            Add / Edit
          </button>
        </div>

        {profile.projects.length === 0 ? (
          <p className="text-sm text-slate-500">No projects added yet.</p>
        ) : (
          <div className="space-y-4">
            {profile.projects.map((proj) => (
              <div key={proj.id} className="rounded-lg border border-slate-200 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900">{proj.title}</h3>
                  {proj.url && (
                    <a
                      href={proj.url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs font-medium text-indigo-600 hover:underline"
                    >
                      View Project
                    </a>
                  )}
                </div>
                {proj.description && (
                  <p className="mt-1 text-sm text-slate-700">{proj.description}</p>
                )}
                {proj.contributions.length > 0 && (
                  <ul className="mt-2 list-disc list-inside space-y-1 text-sm text-slate-700">
                    {proj.contributions.map((c, i) => (
                      <li key={i}>{c}</li>
                    ))}
                  </ul>
                )}
                {proj.technologies.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {proj.technologies.map((tech) => (
                      <span
                        key={tech}
                        className="rounded bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700"
                      >
                        {tech}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Certifications & Achievements */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <section className="bg-white rounded-xl border border-slate-200 p-6">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Award className="h-5 w-5 text-indigo-600" />
              <h2 className="text-base font-semibold text-slate-900">Certifications</h2>
            </div>
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
            >
              Add / Edit
            </button>
          </div>
          {profile.certifications.length === 0 ? (
            <p className="text-sm text-slate-500">No certifications added yet.</p>
          ) : (
            <ul className="space-y-3">
              {profile.certifications.map((c) => (
                <li key={c.id} className="text-sm">
                  <p className="font-semibold text-slate-900">{c.name}</p>
                  <p className="text-xs text-slate-500">
                    {c.issuer} {c.issueDate ? `· ${c.issueDate}` : ''}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="bg-white rounded-xl border border-slate-200 p-6">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Trophy className="h-5 w-5 text-indigo-600" />
              <h2 className="text-base font-semibold text-slate-900">Achievements</h2>
            </div>
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
            >
              Add / Edit
            </button>
          </div>
          {profile.achievements.length === 0 ? (
            <p className="text-sm text-slate-500">No achievements added yet.</p>
          ) : (
            <ul className="space-y-3">
              {profile.achievements.map((a) => (
                <li key={a.id} className="text-sm">
                  <p className="font-semibold text-slate-900">{a.title}</p>
                  {a.description && a.description !== a.title && (
                    <p className="text-xs text-slate-600 mt-0.5">{a.description}</p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
