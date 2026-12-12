import React, { useState } from 'react';
import {
  Plus,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  Sparkles,
  User as UserIcon,
  Briefcase,
  GraduationCap,
  Code2,
  FolderGit2,
  Award,
  Trophy,
  Save,
  X,
} from 'lucide-react';
import {
  CAREER_STAGE_LABELS,
  type AchievementRecord,
  type CareerProfileData,
  type CareerStage,
  type CertificationRecord,
  type EducationRecord,
  type ProjectRecord,
  type ProvenanceSource,
  type SkillsData,
  type WorkExperienceRecord,
} from '../types';

interface Props {
  initialProfile: CareerProfileData;
  mode: 'review' | 'edit';
  saving?: boolean;
  onSave: (profile: CareerProfileData) => Promise<void>;
  onCancel?: () => void;
}

function ProvenanceBadge({
  source,
  needsReview,
}: {
  source?: ProvenanceSource;
  needsReview?: boolean;
}) {
  if (needsReview) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11px] font-medium text-amber-800">
        <AlertTriangle className="h-3 w-3" />
        Needs review
      </span>
    );
  }
  if (source === 'extracted') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[11px] font-medium text-indigo-700">
        <Sparkles className="h-3 w-3" />
        Extracted from resume
      </span>
    );
  }
  if (source === 'confirmed') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
        <CheckCircle2 className="h-3 w-3" />
        Confirmed
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full bg-slate-100 border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-600">
      Manually added
    </span>
  );
}

const SKILL_CATEGORIES: Array<{
  key: keyof Omit<SkillsData, 'source' | 'needsReview'>;
  label: string;
  placeholder: string;
}> = [
  { key: 'languages', label: 'Programming Languages', placeholder: 'e.g., Python, Java, TypeScript' },
  { key: 'frameworks', label: 'Frameworks & Tools', placeholder: 'e.g., React, Node.js, Docker' },
  { key: 'databases', label: 'Databases', placeholder: 'e.g., PostgreSQL, MongoDB' },
  { key: 'analyticalTools', label: 'Data & Analytical Tools', placeholder: 'e.g., Power BI, Excel, Tableau' },
  { key: 'technical', label: 'Other Technical Skills', placeholder: 'e.g., System Design, REST APIs' },
  { key: 'soft', label: 'Soft Skills', placeholder: 'e.g., Communication, Leadership' },
];

export function CareerProfileEditor({ initialProfile, mode, saving, onSave, onCancel }: Props) {
  const [profile, setProfile] = useState<CareerProfileData>(initialProfile);
  const [skillInputs, setSkillInputs] = useState<Record<string, string>>({});

  const updatePersonal = (field: keyof CareerProfileData['personalInfo'], value: string) => {
    setProfile((prev) => ({
      ...prev,
      personalInfo: {
        ...prev.personalInfo,
        [field]: value,
        source: prev.personalInfo.source === 'extracted' ? 'confirmed' : prev.personalInfo.source || 'manual',
        needsReview: false,
      },
    }));
  };

  const addSkill = (category: keyof Omit<SkillsData, 'source' | 'needsReview'>) => {
    const raw = (skillInputs[category] || '').trim();
    if (!raw) return;
    const tokens = raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    setProfile((prev) => {
      const existing = prev.skills[category];
      const existingLower = new Set(existing.map((s) => s.toLowerCase()));
      const additions = tokens.filter((t) => !existingLower.has(t.toLowerCase()));
      return {
        ...prev,
        skills: {
          ...prev.skills,
          [category]: [...existing, ...additions],
          source: prev.skills.source === 'extracted' ? 'confirmed' : 'manual',
        },
      };
    });
    setSkillInputs((prev) => ({ ...prev, [category]: '' }));
  };

  const removeSkill = (category: keyof Omit<SkillsData, 'source' | 'needsReview'>, skill: string) => {
    setProfile((prev) => ({
      ...prev,
      skills: {
        ...prev.skills,
        [category]: prev.skills[category].filter((s) => s !== skill),
      },
    }));
  };

  const addEducation = () => {
    const item: EducationRecord = {
      id: crypto.randomUUID(),
      institution: '',
      degree: '',
      specialization: '',
      startYear: '',
      graduationYear: '',
      grade: '',
      source: 'manual',
    };
    setProfile((p) => ({ ...p, education: [...p.education, item] }));
  };

  const updateEducation = (id: string, patch: Partial<EducationRecord>) => {
    setProfile((p) => ({
      ...p,
      education: p.education.map((e) => (e.id === id ? { ...e, ...patch, needsReview: false } : e)),
    }));
  };

  const removeEducation = (id: string) => {
    setProfile((p) => ({ ...p, education: p.education.filter((e) => e.id !== id) }));
  };

  const addExperience = () => {
    const item: WorkExperienceRecord = {
      id: crypto.randomUUID(),
      company: '',
      jobTitle: '',
      employmentType: 'Full-time',
      startDate: '',
      endDate: '',
      isCurrent: false,
      responsibilities: [],
      achievements: [],
      source: 'manual',
    };
    setProfile((p) => ({ ...p, workExperience: [...p.workExperience, item] }));
  };

  const updateExperience = (id: string, patch: Partial<WorkExperienceRecord>) => {
    setProfile((p) => ({
      ...p,
      workExperience: p.workExperience.map((w) =>
        w.id === id ? { ...w, ...patch, needsReview: false } : w
      ),
    }));
  };

  const removeExperience = (id: string) => {
    setProfile((p) => ({ ...p, workExperience: p.workExperience.filter((w) => w.id !== id) }));
  };

  const addProject = () => {
    const item: ProjectRecord = {
      id: crypto.randomUUID(),
      title: '',
      description: '',
      technologies: [],
      url: '',
      contributions: [],
      source: 'manual',
    };
    setProfile((p) => ({ ...p, projects: [...p.projects, item] }));
  };

  const updateProject = (id: string, patch: Partial<ProjectRecord>) => {
    setProfile((p) => ({
      ...p,
      projects: p.projects.map((pr) => (pr.id === id ? { ...pr, ...patch, needsReview: false } : pr)),
    }));
  };

  const removeProject = (id: string) => {
    setProfile((p) => ({ ...p, projects: p.projects.filter((pr) => pr.id !== id) }));
  };

  const addCertification = () => {
    const item: CertificationRecord = {
      id: crypto.randomUUID(),
      name: '',
      issuer: '',
      issueDate: '',
      credentialUrl: '',
      source: 'manual',
    };
    setProfile((p) => ({ ...p, certifications: [...p.certifications, item] }));
  };

  const updateCertification = (id: string, patch: Partial<CertificationRecord>) => {
    setProfile((p) => ({
      ...p,
      certifications: p.certifications.map((c) =>
        c.id === id ? { ...c, ...patch, needsReview: false } : c
      ),
    }));
  };

  const removeCertification = (id: string) => {
    setProfile((p) => ({ ...p, certifications: p.certifications.filter((c) => c.id !== id) }));
  };

  const addAchievement = () => {
    const item: AchievementRecord = {
      id: crypto.randomUUID(),
      title: '',
      category: 'achievement',
      description: '',
      source: 'manual',
    };
    setProfile((p) => ({ ...p, achievements: [...p.achievements, item] }));
  };

  const updateAchievement = (id: string, patch: Partial<AchievementRecord>) => {
    setProfile((p) => ({
      ...p,
      achievements: p.achievements.map((a) =>
        a.id === id ? { ...a, ...patch, needsReview: false } : a
      ),
    }));
  };

  const removeAchievement = (id: string) => {
    setProfile((p) => ({ ...p, achievements: p.achievements.filter((a) => a.id !== id) }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSave(profile);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Career Stage */}
      <section className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Career Stage</h2>
            <p className="text-sm text-slate-500">
              Helps Careerly tailor profile completeness rules so freshers and experienced professionals are evaluated fairly.
            </p>
          </div>
          <select
            aria-label="Career Stage"
            value={profile.careerStage}
            onChange={(e) => setProfile((p) => ({ ...p, careerStage: e.target.value as CareerStage }))}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          >
            {(Object.keys(CAREER_STAGE_LABELS) as CareerStage[]).map((stage) => (
              <option key={stage} value={stage}>
                {CAREER_STAGE_LABELS[stage]}
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* 1. Personal Information */}
      <section className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6">
        <div className="flex items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <UserIcon className="h-5 w-5 text-indigo-600" />
            <h2 className="text-base font-semibold text-slate-900">Personal Information</h2>
          </div>
          <ProvenanceBadge
            source={profile.personalInfo.source}
            needsReview={profile.personalInfo.needsReview}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
            <input
              type="text"
              value={profile.personalInfo.fullName}
              onChange={(e) => updatePersonal('fullName', e.target.value)}
              placeholder="Your full name"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Email Address</label>
            <input
              type="email"
              value={profile.personalInfo.email}
              onChange={(e) => updatePersonal('email', e.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Phone Number</label>
            <input
              type="text"
              value={profile.personalInfo.phone}
              onChange={(e) => updatePersonal('phone', e.target.value)}
              placeholder="+91 98765 43210"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">City &amp; Location</label>
            <input
              type="text"
              value={profile.personalInfo.location}
              onChange={(e) => updatePersonal('location', e.target.value)}
              placeholder="e.g., Bengaluru, India"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">LinkedIn URL</label>
            <input
              type="url"
              value={profile.personalInfo.linkedinUrl}
              onChange={(e) => updatePersonal('linkedinUrl', e.target.value)}
              placeholder="https://linkedin.com/in/username"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">GitHub URL</label>
            <input
              type="url"
              value={profile.personalInfo.githubUrl}
              onChange={(e) => updatePersonal('githubUrl', e.target.value)}
              placeholder="https://github.com/username"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Portfolio / Personal Website
            </label>
            <input
              type="url"
              value={profile.personalInfo.portfolioUrl}
              onChange={(e) => updatePersonal('portfolioUrl', e.target.value)}
              placeholder="https://yourportfolio.dev"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </div>
      </section>

      {/* 2. Professional Summary */}
      <section className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6">
        <div className="flex items-center justify-between gap-2 mb-4">
          <h2 className="text-base font-semibold text-slate-900">Professional Summary</h2>
          <ProvenanceBadge
            source={profile.professionalSummary.source}
            needsReview={profile.professionalSummary.needsReview}
          />
        </div>
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Summary</label>
            <textarea
              rows={3}
              value={profile.professionalSummary.summary}
              onChange={(e) =>
                setProfile((p) => ({
                  ...p,
                  professionalSummary: {
                    ...p.professionalSummary,
                    summary: e.target.value,
                    source: p.professionalSummary.source === 'extracted' ? 'confirmed' : 'manual',
                  },
                }))
              }
              placeholder="Briefly describe your background, core strengths, and focus areas..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Career Objective (optional)
            </label>
            <textarea
              rows={2}
              value={profile.professionalSummary.careerObjective}
              onChange={(e) =>
                setProfile((p) => ({
                  ...p,
                  professionalSummary: {
                    ...p.professionalSummary,
                    careerObjective: e.target.value,
                    source: p.professionalSummary.source === 'extracted' ? 'confirmed' : 'manual',
                  },
                }))
              }
              placeholder="What kind of roles or opportunities are you targeting?"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </div>
      </section>

      {/* 3. Education */}
      <section className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6">
        <div className="flex items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <GraduationCap className="h-5 w-5 text-indigo-600" />
            <h2 className="text-base font-semibold text-slate-900">Education</h2>
          </div>
          <button
            type="button"
            onClick={addEducation}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Education
          </button>
        </div>

        {profile.education.length === 0 ? (
          <p className="text-sm text-slate-500">No education records added yet.</p>
        ) : (
          <div className="space-y-4">
            {profile.education.map((edu) => (
              <div key={edu.id} className="rounded-lg border border-slate-200 p-4 space-y-3 bg-slate-50/50">
                <div className="flex items-center justify-between gap-2">
                  <ProvenanceBadge source={edu.source} needsReview={edu.needsReview} />
                  <button
                    type="button"
                    onClick={() => removeEducation(edu.id)}
                    className="inline-flex items-center gap-1 text-xs text-rose-600 hover:text-rose-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Remove
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Institution</label>
                    <input
                      type="text"
                      value={edu.institution}
                      onChange={(e) => updateEducation(edu.id, { institution: e.target.value })}
                      placeholder="e.g., NIT Trichy / Delhi University"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Degree</label>
                    <input
                      type="text"
                      value={edu.degree}
                      onChange={(e) => updateEducation(edu.id, { degree: e.target.value })}
                      placeholder="e.g., B.Tech, B.Sc, MBA"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Specialization</label>
                    <input
                      type="text"
                      value={edu.specialization}
                      onChange={(e) => updateEducation(edu.id, { specialization: e.target.value })}
                      placeholder="e.g., Computer Science"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Start Year</label>
                      <input
                        type="text"
                        value={edu.startYear}
                        onChange={(e) => updateEducation(edu.id, { startYear: e.target.value })}
                        placeholder="2020"
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Grad Year</label>
                      <input
                        type="text"
                        value={edu.graduationYear}
                        onChange={(e) => updateEducation(edu.id, { graduationYear: e.target.value })}
                        placeholder="2024"
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">CGPA / %</label>
                      <input
                        type="text"
                        value={edu.grade}
                        onChange={(e) => updateEducation(edu.id, { grade: e.target.value })}
                        placeholder="8.6"
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm"
                      />
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 4. Work Experience */}
      <section className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6">
        <div className="flex items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <Briefcase className="h-5 w-5 text-indigo-600" />
            <h2 className="text-base font-semibold text-slate-900">Work Experience</h2>
          </div>
          <button
            type="button"
            onClick={addExperience}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Experience
          </button>
        </div>

        {profile.workExperience.length === 0 ? (
          <p className="text-sm text-slate-500">
            No work experience added. If you are a student or fresher, this section is optional.
          </p>
        ) : (
          <div className="space-y-4">
            {profile.workExperience.map((exp) => (
              <div key={exp.id} className="rounded-lg border border-slate-200 p-4 space-y-3 bg-slate-50/50">
                <div className="flex items-center justify-between gap-2">
                  <ProvenanceBadge source={exp.source} needsReview={exp.needsReview} />
                  <button
                    type="button"
                    onClick={() => removeExperience(exp.id)}
                    className="inline-flex items-center gap-1 text-xs text-rose-600 hover:text-rose-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Remove
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Job Title</label>
                    <input
                      type="text"
                      value={exp.jobTitle}
                      onChange={(e) => updateExperience(exp.id, { jobTitle: e.target.value })}
                      placeholder="e.g., Software Engineer"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Company Name</label>
                    <input
                      type="text"
                      value={exp.company}
                      onChange={(e) => updateExperience(exp.id, { company: e.target.value })}
                      placeholder="e.g., Infosys / Razorpay"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Employment Type</label>
                    <select
                      value={exp.employmentType}
                      onChange={(e) => updateExperience(exp.id, { employmentType: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      <option value="">Select type</option>
                      <option value="Full-time">Full-time</option>
                      <option value="Internship">Internship</option>
                      <option value="Freelance">Freelance</option>
                      <option value="Contract">Contract</option>
                      <option value="Part-time">Part-time</option>
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Start Date</label>
                      <input
                        type="text"
                        value={exp.startDate}
                        onChange={(e) => updateExperience(exp.id, { startDate: e.target.value })}
                        placeholder="Jun 2022"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">End Date</label>
                      <input
                        type="text"
                        disabled={exp.isCurrent}
                        value={exp.isCurrent ? 'Present' : exp.endDate}
                        onChange={(e) => updateExperience(exp.id, { endDate: e.target.value })}
                        placeholder="Present"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-100"
                      />
                    </div>
                  </div>
                </div>

                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={exp.isCurrent}
                    onChange={(e) =>
                      updateExperience(exp.id, {
                        isCurrent: e.target.checked,
                        endDate: e.target.checked ? 'Present' : '',
                      })
                    }
                    className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600"
                  />
                  <span>I currently work here</span>
                </label>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Responsibilities (one per line)
                  </label>
                  <textarea
                    rows={3}
                    value={exp.responsibilities.join('\n')}
                    onChange={(e) =>
                      updateExperience(exp.id, {
                        responsibilities: e.target.value.split('\n'),
                      })
                    }
                    placeholder="Describe your day-to-day responsibilities..."
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Key Achievements (one per line)
                  </label>
                  <textarea
                    rows={2}
                    value={exp.achievements.join('\n')}
                    onChange={(e) =>
                      updateExperience(exp.id, {
                        achievements: e.target.value.split('\n'),
                      })
                    }
                    placeholder="Any measurable impact or awards..."
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 5. Skills */}
      <section className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6">
        <div className="flex items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <Code2 className="h-5 w-5 text-indigo-600" />
            <h2 className="text-base font-semibold text-slate-900">Skills</h2>
          </div>
          <ProvenanceBadge source={profile.skills.source} needsReview={profile.skills.needsReview} />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {SKILL_CATEGORIES.map((cat) => (
            <div key={cat.key} className="rounded-lg border border-slate-200 p-3.5 bg-slate-50/40">
              <label className="block text-xs font-semibold text-slate-700 mb-2">{cat.label}</label>
              <div className="flex flex-wrap gap-1.5 mb-2.5 min-h-[24px]">
                {profile.skills[cat.key].map((skill) => (
                  <span
                    key={skill}
                    className="inline-flex items-center gap-1 rounded-md bg-white border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700"
                  >
                    {skill}
                    <button
                      type="button"
                      onClick={() => removeSkill(cat.key, skill)}
                      aria-label={`Remove ${skill}`}
                      className="text-slate-400 hover:text-rose-600"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={skillInputs[cat.key] || ''}
                  onChange={(e) => setSkillInputs((p) => ({ ...p, [cat.key]: e.target.value }))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addSkill(cat.key);
                    }
                  }}
                  placeholder={cat.placeholder}
                  className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
                <button
                  type="button"
                  onClick={() => addSkill(cat.key)}
                  className="rounded-lg bg-slate-100 hover:bg-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700"
                >
                  Add
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 6. Projects */}
      <section className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6">
        <div className="flex items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <FolderGit2 className="h-5 w-5 text-indigo-600" />
            <h2 className="text-base font-semibold text-slate-900">Projects</h2>
          </div>
          <button
            type="button"
            onClick={addProject}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Project
          </button>
        </div>

        {profile.projects.length === 0 ? (
          <p className="text-sm text-slate-500">No projects added yet.</p>
        ) : (
          <div className="space-y-4">
            {profile.projects.map((proj) => (
              <div key={proj.id} className="rounded-lg border border-slate-200 p-4 space-y-3 bg-slate-50/50">
                <div className="flex items-center justify-between gap-2">
                  <ProvenanceBadge source={proj.source} needsReview={proj.needsReview} />
                  <button
                    type="button"
                    onClick={() => removeProject(proj.id)}
                    className="inline-flex items-center gap-1 text-xs text-rose-600 hover:text-rose-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Remove
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Project Title</label>
                    <input
                      type="text"
                      value={proj.title}
                      onChange={(e) => updateProject(proj.id, { title: e.target.value })}
                      placeholder="e.g., E-Commerce Analytics Dashboard"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Project URL</label>
                    <input
                      type="url"
                      value={proj.url}
                      onChange={(e) => updateProject(proj.id, { url: e.target.value })}
                      placeholder="https://github.com/..."
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Technologies Used (comma-separated)
                    </label>
                    <input
                      type="text"
                      value={proj.technologies.join(', ')}
                      onChange={(e) =>
                        updateProject(proj.id, {
                          technologies: e.target.value.split(',').map((t) => t.trim()),
                        })
                      }
                      placeholder="React, TypeScript, PostgreSQL"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
                    <textarea
                      rows={2}
                      value={proj.description}
                      onChange={(e) => updateProject(proj.id, { description: e.target.value })}
                      placeholder="What does this project do?"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Key Contributions (one per line)
                    </label>
                    <textarea
                      rows={2}
                      value={proj.contributions.join('\n')}
                      onChange={(e) =>
                        updateProject(proj.id, { contributions: e.target.value.split('\n') })
                      }
                      placeholder="Your specific technical contributions..."
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 7. Certifications */}
      <section className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6">
        <div className="flex items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <Award className="h-5 w-5 text-indigo-600" />
            <h2 className="text-base font-semibold text-slate-900">Certifications</h2>
          </div>
          <button
            type="button"
            onClick={addCertification}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Certification
          </button>
        </div>

        {profile.certifications.length === 0 ? (
          <p className="text-sm text-slate-500">No certifications added yet.</p>
        ) : (
          <div className="space-y-3">
            {profile.certifications.map((cert) => (
              <div key={cert.id} className="rounded-lg border border-slate-200 p-4 space-y-3 bg-slate-50/50">
                <div className="flex items-center justify-between gap-2">
                  <ProvenanceBadge source={cert.source} needsReview={cert.needsReview} />
                  <button
                    type="button"
                    onClick={() => removeCertification(cert.id)}
                    className="inline-flex items-center gap-1 text-xs text-rose-600 hover:text-rose-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Remove
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Certification Name</label>
                    <input
                      type="text"
                      value={cert.name}
                      onChange={(e) => updateCertification(cert.id, { name: e.target.value })}
                      placeholder="e.g., AWS Certified Cloud Practitioner"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Issuing Organization</label>
                    <input
                      type="text"
                      value={cert.issuer}
                      onChange={(e) => updateCertification(cert.id, { issuer: e.target.value })}
                      placeholder="e.g., Amazon Web Services"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Issue Date</label>
                    <input
                      type="text"
                      value={cert.issueDate}
                      onChange={(e) => updateCertification(cert.id, { issueDate: e.target.value })}
                      placeholder="e.g., Aug 2024"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Credential URL</label>
                    <input
                      type="url"
                      value={cert.credentialUrl}
                      onChange={(e) => updateCertification(cert.id, { credentialUrl: e.target.value })}
                      placeholder="https://..."
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 8. Achievements & Other Information */}
      <section className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6">
        <div className="flex items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <Trophy className="h-5 w-5 text-indigo-600" />
            <h2 className="text-base font-semibold text-slate-900">Achievements &amp; Activities</h2>
          </div>
          <button
            type="button"
            onClick={addAchievement}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Achievement
          </button>
        </div>

        {profile.achievements.length === 0 ? (
          <p className="text-sm text-slate-500">No achievements, awards, or activities added yet.</p>
        ) : (
          <div className="space-y-3">
            {profile.achievements.map((ach) => (
              <div key={ach.id} className="rounded-lg border border-slate-200 p-4 space-y-3 bg-slate-50/50">
                <div className="flex items-center justify-between gap-2">
                  <ProvenanceBadge source={ach.source} needsReview={ach.needsReview} />
                  <button
                    type="button"
                    onClick={() => removeAchievement(ach.id)}
                    className="inline-flex items-center gap-1 text-xs text-rose-600 hover:text-rose-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Remove
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">Title</label>
                    <input
                      type="text"
                      value={ach.title}
                      onChange={(e) => updateAchievement(ach.id, { title: e.target.value })}
                      placeholder="e.g., Smart India Hackathon Finalist"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                    <select
                      value={ach.category}
                      onChange={(e) =>
                        updateAchievement(ach.id, {
                          category: e.target.value as AchievementRecord['category'],
                        })
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      <option value="achievement">Achievement</option>
                      <option value="award">Award</option>
                      <option value="publication">Publication</option>
                      <option value="extracurricular">Extracurricular</option>
                    </select>
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block text-xs font-medium text-slate-700 mb-1">Details</label>
                    <textarea
                      rows={2}
                      value={ach.description}
                      onChange={(e) => updateAchievement(ach.id, { description: e.target.value })}
                      placeholder="Brief context or outcome..."
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Sticky Action Bar */}
      <div className="sticky bottom-4 z-20 flex flex-wrap items-center justify-end gap-3 rounded-xl border border-slate-200 bg-white/95 backdrop-blur px-5 py-3.5 shadow-md">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60 transition-colors"
        >
          <Save className="h-4 w-4" />
          <span>
            {saving
              ? 'Saving...'
              : mode === 'review'
                ? 'Confirm & Save Career Profile'
                : 'Save Career Profile'}
          </span>
        </button>
      </div>
    </form>
  );
}
