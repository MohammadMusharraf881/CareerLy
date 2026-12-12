import type {
  AdvancedJobMatch,
  CareerProfileData,
  ExtractedJobRequirements,
  JobFitAnalysis,
  JobPreferences,
  MatchClassification,
  ReadinessGuidance,
  WorkArrangement,
} from '../types/index.js';
import { normalizeSkillKey, RELATED_SKILL_GROUPS } from './skillNormalization.js';

export interface UnifiedMatchJobInput {
  title: string;
  location?: string;
  workArrangement?: WorkArrangement;
  experienceLevel?: string;
  educationRequirements?: string;
  requirements: ExtractedJobRequirements;
}

export interface UnifiedMatchResult {
  score: number;
  classification: MatchClassification;
  recommendationCategory: AdvancedJobMatch['recommendationCategory'];
  matchedSkills: string[];
  partialMatches: string[];
  missingCriticalSkills: string[];
  missingOptionalSkills: string[];
  experienceSatisfied: boolean;
  educationSatisfied: boolean;
  whyItMatches: string[];
  whatToImprove: string[];
  strengths: string[];
  recommendations: string[];
  readinessGuidance: ReadinessGuidance;
  readinessSummary: string;
  suggestedInterviewTopics: string[];
  suggestedResumeActions: string[];
  fitAnalysis: JobFitAnalysis;
  advancedMatch: AdvancedJobMatch;
}

export function collectNormalizedUserSkillSet(profile: CareerProfileData): Set<string> {
  const all = [
    ...profile.skills.technical,
    ...profile.skills.languages,
    ...profile.skills.frameworks,
    ...profile.skills.databases,
    ...profile.skills.analyticalTools,
    ...profile.skills.soft,
    ...profile.projects.flatMap((p) => p.technologies),
  ];
  return new Set(all.map((s) => normalizeSkillKey(s)).filter(Boolean));
}

function isExperienceSatisfied(profile: CareerProfileData, experienceLevel?: string): boolean {
  const expCount = profile.workExperience.length;
  const raw = (experienceLevel || '').trim().toLowerCase();
  if (!raw || raw === 'not specified') return true;
  if (raw.includes('intern') || raw.includes('fresher') || raw.includes('entry') || raw.startsWith('0-1') || raw.startsWith('0–1')) {
    return true;
  }
  if (raw.includes('senior') || raw.includes('lead') || raw.includes('5-10') || raw.includes('10+')) {
    return expCount >= 2;
  }
  if (raw.startsWith('1-3') || raw.includes('1–3') || raw.includes('1-3')) {
    return expCount >= 1;
  }
  if (raw.startsWith('3-5') || raw.includes('3–5')) {
    return expCount >= 2;
  }
  return expCount >= 0;
}

/**
 * Unified job matching engine shared by /api/jobs and /api/discovery.
 *
 * Scoring breakdown (0–100):
 * - Requirement Skill Alignment (0–85 pts): Weighted coverage of required skills (80% weight when
 *   preferred skills exist, 100% otherwise) + preferred skills (20% weight). Exact/text-evidenced
 *   matches count 1.0x; related-group partial matches count 0.5x. If a JD specifies zero skills,
 *   candidates with education/work records start at 55 pts (25 pts otherwise).
 * - Context Alignment Bonus (0–15 pts):
 *   +5 pts if experience level aligns with work history
 *   +5 pts if job title matches user's preferred target roles
 *   +5 pts if job location or work arrangement matches user's preferences
 * - Final score is clamped to [10, 100].
 */
export function evaluateUnifiedJobMatch(
  profile: CareerProfileData,
  prefs: JobPreferences,
  job: UnifiedMatchJobInput
): UnifiedMatchResult {
  const userSkills = collectNormalizedUserSkillSet(profile);
  const fullTextBlob = [
    profile.professionalSummary.summary,
    ...profile.workExperience.flatMap((w) => [w.jobTitle, ...w.responsibilities, ...w.achievements]),
    ...profile.projects.flatMap((p) => [p.title, p.description, ...p.contributions]),
  ]
    .join(' ')
    .toLowerCase();

  const hasExactOrTextSkill = (skill: string): boolean => {
    const norm = normalizeSkillKey(skill);
    if (norm && userSkills.has(norm)) return true;
    const rawLower = skill.trim().toLowerCase();
    if (rawLower && userSkills.has(rawLower)) return true;
    if (!rawLower) return false;
    const escaped = rawLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i').test(fullTextBlob);
  };

  const hasRelatedSkill = (skill: string): boolean => {
    const norm = normalizeSkillKey(skill);
    return RELATED_SKILL_GROUPS.some(
      (grp) => grp.includes(norm) && grp.some((member) => userSkills.has(member))
    );
  };

  const matchedSkills: string[] = [];
  const partialMatches: string[] = [];
  const missingCriticalSkills: string[] = [];
  const missingOptionalSkills: string[] = [];

  let matchedReq = 0;
  let partialReq = 0;
  for (const skill of job.requirements.requiredSkills) {
    if (hasExactOrTextSkill(skill)) {
      matchedSkills.push(skill);
      matchedReq++;
    } else if (hasRelatedSkill(skill)) {
      partialMatches.push(skill);
      partialReq++;
    } else {
      missingCriticalSkills.push(skill);
    }
  }

  let matchedPref = 0;
  let partialPref = 0;
  for (const skill of job.requirements.preferredSkills) {
    if (hasExactOrTextSkill(skill)) {
      matchedSkills.push(skill);
      matchedPref++;
    } else if (hasRelatedSkill(skill)) {
      partialMatches.push(skill);
      partialPref++;
    } else {
      missingOptionalSkills.push(skill);
    }
  }

  const totalReq = job.requirements.requiredSkills.length;
  const totalPref = job.requirements.preferredSkills.length;

  let requirementBaseScore = 0;
  if (totalReq === 0 && totalPref === 0) {
    requirementBaseScore =
      profile.education.length > 0 || profile.workExperience.length > 0 ? 55 : 25;
  } else if (totalPref > 0) {
    const reqRatio = totalReq > 0 ? (matchedReq + partialReq * 0.5) / totalReq : 1;
    const prefRatio = (matchedPref + partialPref * 0.5) / totalPref;
    requirementBaseScore = Math.round((0.8 * reqRatio + 0.2 * prefRatio) * 85);
  } else {
    const reqRatio = (matchedReq + partialReq * 0.5) / totalReq;
    requirementBaseScore = Math.round(reqRatio * 85);
  }

  const expSource = job.experienceLevel || job.requirements.experienceLevel;
  const experienceSatisfied = isExperienceSatisfied(profile, expSource);
  const eduReq = (job.educationRequirements || '').trim();
  const educationSatisfied =
    !eduReq || eduReq === 'Not specified' || profile.education.length > 0;

  let contextBonus = experienceSatisfied ? 5 : 0;
  if (prefs.targetRoles.some((r) => job.title.toLowerCase().includes(r.toLowerCase()))) {
    contextBonus += 5;
  }
  const jobLocationLower = (job.location || '').toLowerCase();
  if (
    (jobLocationLower &&
      prefs.preferredLocations.some((loc) => jobLocationLower.includes(loc.toLowerCase()))) ||
    (job.workArrangement && prefs.preferredArrangements.includes(job.workArrangement))
  ) {
    contextBonus += 5;
  }

  const score = Math.min(100, Math.max(10, requirementBaseScore + contextBonus));

  let classification: MatchClassification = 'low_relevance';
  if (score >= 70 && experienceSatisfied) classification = 'strong_match';
  else if (score >= 45) classification = 'potential_match';
  else if (score >= 25) classification = 'stretch_opportunity';

  const whyItMatches: string[] = [];
  if (matchedSkills.length > 0) {
    whyItMatches.push(
      `Matches ${matchedSkills.length} listed skill(s): ${matchedSkills.slice(0, 5).join(', ')}.`
    );
  }
  if (partialMatches.length > 0) {
    whyItMatches.push(
      `Related experience detected for: ${partialMatches.join(', ')} (missing direct listing, not confirmed lack).`
    );
  }
  if (experienceSatisfied && expSource && expSource !== 'Not specified') {
    whyItMatches.push(`Your career stage aligns with the ${expSource} experience range.`);
  }
  if (job.workArrangement && prefs.preferredArrangements.includes(job.workArrangement)) {
    whyItMatches.push(`Matches your preferred ${job.workArrangement} work arrangement.`);
  }

  const strengths: string[] = [...whyItMatches];
  if (profile.workExperience.length > 0) {
    strengths.push(
      `Has ${profile.workExperience.length} work experience record(s) to reference in applications.`
    );
  }
  if (profile.projects.length > 0) {
    strengths.push(
      `Has ${profile.projects.length} project(s) demonstrating practical implementation.`
    );
  }

  const whatToImprove: string[] = [];
  if (missingCriticalSkills.length > 0) {
    whatToImprove.push(
      `Build or verify missing required skills: ${missingCriticalSkills.slice(0, 4).join(', ')}.`
    );
  }
  if (!experienceSatisfied && expSource) {
    whatToImprove.push(
      `Role asks for ${expSource} experience; highlight impactful projects or internships.`
    );
  }
  if (!profile.professionalSummary.summary.trim()) {
    whatToImprove.push('Add a tailored professional summary before applying.');
  }

  const recommendations: string[] = [];
  if (missingCriticalSkills.length > 0) {
    recommendations.push(
      `Focus on building or verifying critical missing skills: ${missingCriticalSkills.slice(0, 4).join(', ')}.`
    );
  }
  if (missingOptionalSkills.length > 0) {
    recommendations.push(
      `Optional skills that could strengthen your profile: ${missingOptionalSkills.slice(0, 3).join(', ')}.`
    );
  }
  if (matchedSkills.length > 0) {
    recommendations.push(
      'Use the Resume Improvement Studio to highlight your matched skills in bullet points and summary.'
    );
  }

  let readinessGuidance: ReadinessGuidance = 'prepare_first';
  let readinessSummary = '';
  if (classification === 'low_relevance') {
    readinessGuidance = 'consider_another';
    readinessSummary =
      'Major requirement or preference gaps exist. Consider roles closer to your core skills or build foundational skills first.';
  } else if (
    missingCriticalSkills.length <= 1 &&
    experienceSatisfied &&
    profile.professionalSummary.summary.trim().length >= 50
  ) {
    readinessGuidance = 'apply_now';
    readinessSummary =
      'You demonstrate solid alignment with the core requirements and have a complete profile to apply now.';
  } else if (missingCriticalSkills.length <= 1 && experienceSatisfied) {
    readinessGuidance = 'improve_resume_first';
    readinessSummary =
      'You meet most core requirements, but strengthening your summary and bullet points in Resume Studio will better communicate your fit.';
  } else {
    readinessGuidance = 'prepare_first';
    readinessSummary =
      'You have a foundation for this role, but addressing key missing skills via a Learning Roadmap will strengthen your application.';
  }

  let recommendationCategory: AdvancedJobMatch['recommendationCategory'] = 'requires_preparation';
  if (classification === 'strong_match') recommendationCategory = 'strong_matches';
  else if (classification === 'potential_match') recommendationCategory = 'good_opportunities';
  else if (classification === 'stretch_opportunity') recommendationCategory = 'stretch_opportunities';

  const fitAnalysis: JobFitAnalysis = {
    fitScore: score,
    matchedSkills,
    partialMatches,
    missingCriticalSkills,
    missingOptionalSkills,
    strengths,
    recommendations,
    classification,
    readinessGuidance,
  };

  const advancedMatch: AdvancedJobMatch = {
    classification,
    recommendationCategory,
    score,
    matchedSkills,
    partialMatches,
    missingCriticalSkills,
    missingOptionalSkills,
    experienceSatisfied,
    educationSatisfied,
    whyItMatches,
    whatToImprove,
    readinessGuidance,
    readinessSummary,
    suggestedInterviewTopics: [...matchedSkills.slice(0, 3), ...missingCriticalSkills.slice(0, 2)],
    suggestedResumeActions:
      whatToImprove.length > 0
        ? whatToImprove
        : ['Highlight your matched skills and project outcomes at the top of your resume.'],
  };

  return {
    score,
    classification,
    recommendationCategory,
    matchedSkills,
    partialMatches,
    missingCriticalSkills,
    missingOptionalSkills,
    experienceSatisfied,
    educationSatisfied,
    whyItMatches,
    whatToImprove,
    strengths,
    recommendations,
    readinessGuidance,
    readinessSummary,
    suggestedInterviewTopics: advancedMatch.suggestedInterviewTopics,
    suggestedResumeActions: advancedMatch.suggestedResumeActions,
    fitAnalysis,
    advancedMatch,
  };
}
