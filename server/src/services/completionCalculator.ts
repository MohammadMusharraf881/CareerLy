import type {
  CareerProfileData,
  ProfileCompletionResult,
  ProfileCompletionSection,
} from '../types/index.js';

export function calculateProfileCompletion(profile: CareerProfileData): ProfileCompletionResult {
  const stage = profile.careerStage || 'entry_level';

  const pi = profile.personalInfo;
  const hasBasicPersonal = Boolean(pi.fullName?.trim() && pi.email?.trim());
  const hasContactDetails = Boolean(pi.phone?.trim() && pi.location?.trim());
  const personalComplete = hasBasicPersonal && hasContactDetails;
  const personalPartial = hasBasicPersonal && !hasContactDetails;

  const summaryText = (profile.professionalSummary?.summary || profile.professionalSummary?.careerObjective || '').trim();
  const summaryComplete = summaryText.length >= 30;

  const educationComplete = profile.education.some(
    (e) => Boolean(e.institution?.trim() && e.degree?.trim())
  );

  const allSkillsCount =
    profile.skills.technical.length +
    profile.skills.languages.length +
    profile.skills.frameworks.length +
    profile.skills.databases.length +
    profile.skills.analyticalTools.length +
    profile.skills.soft.length;
  const skillsComplete = allSkillsCount >= 3;

  const projectsComplete = profile.projects.some(
    (p) => Boolean(p.title?.trim() && (p.description?.trim() || p.contributions.length > 0))
  );

  const experienceComplete = profile.workExperience.some(
    (w) => Boolean(w.company?.trim() && w.jobTitle?.trim())
  );

  const certsComplete = profile.certifications.some((c) => Boolean(c.name?.trim()));

  let weights: Record<string, { weight: number; required: boolean }>;

  if (stage === 'student_fresher' || stage === 'entry_level') {
    weights = {
      personal: { weight: 20, required: true },
      summary: { weight: 15, required: true },
      education: { weight: 25, required: true },
      skills: { weight: 20, required: true },
      projects: { weight: 20, required: true },
      experience: { weight: 0, required: false },
      certifications: { weight: 0, required: false },
    };
  } else if (stage === 'working_professional' || stage === 'experienced_professional') {
    weights = {
      personal: { weight: 20, required: true },
      summary: { weight: 15, required: true },
      education: { weight: 15, required: true },
      experience: { weight: 30, required: true },
      skills: { weight: 20, required: true },
      projects: { weight: 0, required: false },
      certifications: { weight: 0, required: false },
    };
  } else {
    // career_switcher
    weights = {
      personal: { weight: 20, required: true },
      summary: { weight: 20, required: true },
      education: { weight: 15, required: true },
      skills: { weight: 25, required: true },
      projects: { weight: 10, required: true },
      experience: { weight: 10, required: false },
      certifications: { weight: 0, required: false },
    };
  }

  const sections: ProfileCompletionSection[] = [
    {
      key: 'personal',
      label: 'Personal Information',
      completed: personalComplete,
      weight: weights.personal.weight,
      earned: personalComplete ? weights.personal.weight : personalPartial ? Math.round(weights.personal.weight * 0.5) : 0,
      required: weights.personal.required,
      recommendation: personalComplete
        ? null
        : 'Complete your personal details (full name, email, phone, and city).',
    },
    {
      key: 'summary',
      label: 'Professional Summary',
      completed: summaryComplete,
      weight: weights.summary.weight,
      earned: summaryComplete ? weights.summary.weight : summaryText.length > 0 ? Math.round(weights.summary.weight * 0.5) : 0,
      required: weights.summary.required,
      recommendation: summaryComplete ? null : 'Add a professional summary or career objective.',
    },
    {
      key: 'education',
      label: 'Education',
      completed: educationComplete,
      weight: weights.education.weight,
      earned: educationComplete ? weights.education.weight : 0,
      required: weights.education.required,
      recommendation: educationComplete ? null : 'Add your latest education record.',
    },
    {
      key: 'skills',
      label: 'Skills',
      completed: skillsComplete,
      weight: weights.skills.weight,
      earned: skillsComplete ? weights.skills.weight : allSkillsCount > 0 ? Math.round(weights.skills.weight * 0.5) : 0,
      required: weights.skills.required,
      recommendation: skillsComplete ? null : 'Add at least 3 relevant technical or soft skills.',
    },
    {
      key: 'experience',
      label: 'Work Experience',
      completed: experienceComplete,
      weight: weights.experience.weight,
      earned: experienceComplete ? weights.experience.weight : 0,
      required: weights.experience.required,
      recommendation: experienceComplete
        ? null
        : weights.experience.required
          ? 'Add your work experience or internships.'
          : 'Add work experience or internships, if applicable.',
    },
    {
      key: 'projects',
      label: 'Projects',
      completed: projectsComplete,
      weight: weights.projects.weight,
      earned: projectsComplete ? weights.projects.weight : 0,
      required: weights.projects.required,
      recommendation: projectsComplete
        ? null
        : weights.projects.required
          ? 'Add project descriptions to highlight your practical work.'
          : null,
    },
    {
      key: 'certifications',
      label: 'Certifications',
      completed: certsComplete,
      weight: weights.certifications.weight,
      earned: 0,
      required: weights.certifications.required,
      recommendation: null,
    },
  ];

  const totalEarned = sections.reduce((sum, s) => sum + s.earned, 0);
  const totalWeight = sections.reduce((sum, s) => sum + s.weight, 0);
  const percentage = totalWeight > 0 ? Math.min(100, Math.round((totalEarned / totalWeight) * 100)) : 0;

  const recommendations = sections
    .filter((s) => !s.completed && s.recommendation && (s.required || s.key === 'experience'))
    .map((s) => s.recommendation as string);

  return {
    percentage,
    careerStage: stage,
    sections,
    recommendations,
  };
}
