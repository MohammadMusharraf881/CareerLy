import crypto from 'node:crypto';
import { z } from 'zod';
import { getAsyncDb } from '../db/dbAdapter.js';
import type {
  CareerProfileData,
  ResumeChangeEntry,
  ResumeSuggestion,
  ResumeVersion,
  SuggestionStatus,
  TargetJob,
} from '../types/index.js';
import { getCareerProfile } from './profileService.js';
import { getTargetJob } from './jobService.js';
import { generateStructuredAiJson, sanitizeUntrustedText } from './aiProviderService.js';
import { invalidateCareerSnapshotAsync } from './snapshotInvalidation.js';

const WEAK_STARTER_REGEX = /^(?:worked on|helped with|responsible for|assisted in|assisted with|did|made|handled|involved in)\b/i;

function improveBulletText(bullet: string): { improved: string; reason: string } | null {
  const trimmed = bullet.trim();
  if (!trimmed) return null;

  const isWeakStarter = WEAK_STARTER_REGEX.test(trimmed);
  const isTooShort = trimmed.length < 45;
  const hasMetric = /\d+%?/.test(trimmed);

  if (!isWeakStarter && !isTooShort) {
    return null;
  }

  let rewritten = trimmed;
  if (/^worked on\b/i.test(rewritten)) {
    rewritten = rewritten.replace(/^worked on\b/i, 'Built and maintained');
  } else if (/^helped with\b/i.test(rewritten)) {
    rewritten = rewritten.replace(/^helped with\b/i, 'Contributed to');
  } else if (/^responsible for\b/i.test(rewritten)) {
    rewritten = rewritten.replace(/^responsible for\b/i, 'Owned and delivered');
  } else if (/^assisted (?:in|with)\b/i.test(rewritten)) {
    rewritten = rewritten.replace(/^assisted (?:in|with)\b/i, 'Supported and executed');
  } else if (/^handled\b/i.test(rewritten)) {
    rewritten = rewritten.replace(/^handled\b/i, 'Managed');
  } else if (/^made\b/i.test(rewritten)) {
    rewritten = rewritten.replace(/^made\b/i, 'Created');
  }

  if (!hasMetric) {
    rewritten = `${rewritten.replace(/\.$/, '')} — [add scope or measurable outcome if applicable].`;
  }

  const reasons: string[] = [];
  if (isWeakStarter) reasons.push('uses a passive starter phrase');
  if (isTooShort) reasons.push('is brief and lacks context');
  if (!hasMetric) reasons.push('could include concrete scope or outcome');

  return {
    improved: rewritten,
    reason: `This bullet ${reasons.join(', ')}. Replace the bracketed note only with facts you can verify.`,
  };
}

function buildGroundedSummary(profile: CareerProfileData, job: TargetJob | null): string {
  const allSkills = [
    ...profile.skills.languages,
    ...profile.skills.frameworks,
    ...profile.skills.databases,
    ...profile.skills.analyticalTools,
    ...profile.skills.technical,
  ];

  const matched = job
    ? job.fitAnalysis.matchedSkills.slice(0, 5)
    : allSkills.slice(0, 5);

  const edu = profile.education[0];
  const latestExp = profile.workExperience[0];

  const parts: string[] = [];
  if (latestExp) {
    parts.push(
      `${latestExp.jobTitle || 'Professional'} with experience at ${latestExp.company || 'previous organizations'}`
    );
  } else if (edu) {
    parts.push(
      `${edu.degree || 'Graduate'}${edu.specialization ? ` in ${edu.specialization}` : ''} from ${edu.institution || 'university'}`
    );
  } else {
    parts.push('Motivated candidate');
  }

  if (job) {
    parts[0] += ` targeting ${job.title} roles`;
  }

  if (matched.length > 0) {
    parts.push(`with hands-on skills in ${matched.join(', ')}.`);
  } else {
    parts[0] += '.';
  }

  if (profile.projects.length > 0) {
    parts.push(
      `Demonstrated practical implementation through ${profile.projects.length} project(s) including ${profile.projects[0].title}.`
    );
  }

  return parts.join(' ');
}

export function analyzeResumeForJob(
  profile: CareerProfileData,
  job: TargetJob | null
): {
  suggestions: ResumeSuggestion[];
  missingKeywords: string[];
  weakBulletCount: number;
  sectionsNeedingWork: string[];
} {
  const suggestions: ResumeSuggestion[] = [];
  const sectionsNeedingWork = new Set<string>();

  // 1. Summary analysis
  const currentSummary = profile.professionalSummary.summary.trim();
  const groundedSummary = buildGroundedSummary(profile, job);
  if (currentSummary.length < 60) {
    sectionsNeedingWork.add('Professional Summary');
    suggestions.push({
      id: crypto.randomUUID(),
      section: 'summary',
      title: currentSummary
        ? 'Strengthen brief professional summary'
        : 'Add a tailored professional summary',
      originalText: currentSummary || '(No summary currently present)',
      suggestedText: groundedSummary,
      reason:
        'A concise 2-3 sentence summary grounded in your verified skills and background helps recruiters quickly see your fit.',
      status: 'pending',
    });
  } else if (job && job.fitAnalysis.matchedSkills.length > 0) {
    const missingFromSummary = job.fitAnalysis.matchedSkills.filter(
      (s) => !currentSummary.toLowerCase().includes(s.toLowerCase())
    );
    if (missingFromSummary.length > 0) {
      suggestions.push({
        id: crypto.randomUUID(),
        section: 'summary',
        title: `Highlight verified job-relevant skills (${missingFromSummary.slice(0, 3).join(', ')}) in summary`,
        originalText: currentSummary,
        suggestedText: `${currentSummary.replace(/\.$/, '')}. Experienced with ${missingFromSummary.slice(0, 4).join(', ')}.`,
        reason:
          'You already have these skills in your profile, and mentioning them in your summary improves relevance for this role.',
        status: 'pending',
      });
    }
  }

  // 2. Experience bullet analysis
  let weakBulletCount = 0;
  for (const exp of profile.workExperience) {
    exp.responsibilities.forEach((bullet, idx) => {
      const check = improveBulletText(bullet);
      if (check) {
        weakBulletCount++;
        sectionsNeedingWork.add('Work Experience');
        suggestions.push({
          id: crypto.randomUUID(),
          section: 'experience',
          targetId: `${exp.id}::${idx}`,
          title: `Strengthen bullet in ${exp.jobTitle || 'Experience'} at ${exp.company || 'Company'}`,
          originalText: bullet,
          suggestedText: check.improved,
          reason: check.reason,
          status: 'pending',
        });
      }
    });
  }

  // 3. Project contribution analysis
  for (const proj of profile.projects) {
    if (!proj.description.trim() && proj.contributions.length === 0) {
      sectionsNeedingWork.add('Projects');
      suggestions.push({
        id: crypto.randomUUID(),
        section: 'projects',
        targetId: `${proj.id}::desc`,
        title: `Add description for project "${proj.title}"`,
        originalText: '(No description provided)',
        suggestedText: `Built ${proj.title}${proj.technologies.length > 0 ? ` using ${proj.technologies.join(', ')}` : ''} to [describe problem solved and your contribution].`,
        reason: 'Projects without descriptions do not convey what you built or learned.',
        clarificationPrompt: 'Please replace the bracketed placeholder with what you actually built.',
        status: 'pending',
      });
    } else {
      proj.contributions.forEach((contrib, idx) => {
        const check = improveBulletText(contrib);
        if (check) {
          weakBulletCount++;
          sectionsNeedingWork.add('Projects');
          suggestions.push({
            id: crypto.randomUUID(),
            section: 'projects',
            targetId: `${proj.id}::${idx}`,
            title: `Clarify contribution in project "${proj.title}"`,
            originalText: contrib,
            suggestedText: check.improved,
            reason: check.reason,
            status: 'pending',
          });
        }
      });
    }
  }

  // 4. Missing keywords from Target Job (NEVER fabricate — ask user!)
  const missingKeywords = job
    ? [...job.fitAnalysis.missingCriticalSkills, ...job.fitAnalysis.missingOptionalSkills]
    : [];

  if (missingKeywords.length > 0) {
    sectionsNeedingWork.add('Skills & Keywords');
    suggestions.push({
      id: crypto.randomUUID(),
      section: 'keywords',
      title: `Job keywords not found in your profile (${missingKeywords.slice(0, 5).join(', ')})`,
      originalText: '(Not listed in your current profile)',
      suggestedText:
        'Do NOT add unverified skills. If you have real experience with any of these, add them in My Career Profile; otherwise add them to your Learning Roadmap.',
      reason:
        'Careerly never adds skills just because they appear in a job description. Only include skills you can demonstrate in an interview.',
      clarificationPrompt: `Do you have practical experience with any of: ${missingKeywords.join(', ')}?`,
      status: 'pending',
    });
  }

  return {
    suggestions,
    missingKeywords,
    weakBulletCount,
    sectionsNeedingWork: Array.from(sectionsNeedingWork),
  };
}

function mapVersionRow(
  row: {
    id: string;
    user_id: string;
    target_job_id: string | null;
    version_name: string;
    base_profile_json: string;
    updated_profile_json: string;
    suggestions_json: string;
    missing_keywords_json: string;
    weak_bullet_count: number;
    sections_needing_work_json: string;
    change_history_json: string;
    created_at: string;
    updated_at: string;
  },
  jobTitle?: string
): ResumeVersion {
  return {
    id: row.id,
    userId: row.user_id,
    targetJobId: row.target_job_id,
    targetJobTitle: jobTitle,
    versionName: row.version_name,
    baseProfile: JSON.parse(row.base_profile_json) as CareerProfileData,
    updatedProfile: JSON.parse(row.updated_profile_json) as CareerProfileData,
    suggestions: JSON.parse(row.suggestions_json) as ResumeSuggestion[],
    missingKeywords: JSON.parse(row.missing_keywords_json) as string[],
    weakBulletCount: row.weak_bullet_count,
    sectionsNeedingWork: JSON.parse(row.sections_needing_work_json) as string[],
    changeHistory: JSON.parse(row.change_history_json) as ResumeChangeEntry[],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const aiSummarySchema = z.object({
  tailoredSummary: z.string().min(20),
  reason: z.string().min(10),
});

export async function createResumeVersion(
  userId: string,
  input: { targetJobId?: string | null; versionName?: string }
): Promise<ResumeVersion> {
  const db = getAsyncDb();
  const profile = await getCareerProfile(userId);
  const job = input.targetJobId ? await getTargetJob(userId, input.targetJobId) : null;

  const baseProfile: CareerProfileData = {
    careerStage: profile.careerStage,
    personalInfo: profile.personalInfo,
    professionalSummary: profile.professionalSummary,
    education: profile.education,
    workExperience: profile.workExperience,
    skills: profile.skills,
    projects: profile.projects,
    certifications: profile.certifications,
    achievements: profile.achievements,
  };

  const analysis = analyzeResumeForJob(baseProfile, job);

  // Enhance summary suggestion with AI when configured (strictly without fabricating skills or metrics)
  try {
    const aiRes = await generateStructuredAiJson({
      userId,
      feature: 'resume_improvement',
      systemPrompt:
        'You are a careful resume editor. Write a concise 2-3 sentence professional summary grounded ONLY in the candidate profile and matched job skills. NEVER invent skills, metrics, or experience not present in the profile. Return a JSON object with exact shape: {"tailoredSummary":"string","reason":"string"}.',
      userPrompt: JSON.stringify({
        currentSummary: sanitizeUntrustedText(baseProfile.professionalSummary.summary, 600),
        skills: [...baseProfile.skills.languages, ...baseProfile.skills.frameworks, ...baseProfile.skills.technical].slice(0, 12),
        projects: baseProfile.projects.slice(0, 2).map((p) => p.title),
        targetJobTitle: job?.title,
        matchedSkills: job?.fitAnalysis.matchedSkills,
      }),
      schema: aiSummarySchema,
      temperature: 0.3,
    });
    const sumSug = analysis.suggestions.find((s) => s.section === 'summary');
    if (sumSug) {
      sumSug.suggestedText = aiRes.data.tailoredSummary;
      sumSug.reason = `${aiRes.data.reason} (AI-assisted, grounded in your confirmed profile)`;
    }
  } catch {
    // Keep deterministic grounded summary suggestion when AI key is not set
  }
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const versionName =
    input.versionName?.trim() ||
    (job ? `Tailored for ${job.title}${job.company ? ` (${job.company})` : ''}` : `General Improvement`);

  const initialHistory: ResumeChangeEntry[] = [
    {
      id: crypto.randomUUID(),
      timestamp: now,
      action: 'created',
      section: 'All',
      detail: `Created version "${versionName}" with ${analysis.suggestions.length} suggestion(s).`,
    },
  ];

  await db.run(
    `INSERT INTO resume_versions (
      id, user_id, target_job_id, version_name, base_profile_json, updated_profile_json,
      suggestions_json, missing_keywords_json, weak_bullet_count, sections_needing_work_json,
      change_history_json, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    userId,
    job?.id ?? null,
    versionName,
    JSON.stringify(baseProfile),
    JSON.stringify(baseProfile),
    JSON.stringify(analysis.suggestions),
    JSON.stringify(analysis.missingKeywords),
    analysis.weakBulletCount,
    JSON.stringify(analysis.sectionsNeedingWork),
    JSON.stringify(initialHistory),
    now,
    now
  );

  await invalidateCareerSnapshotAsync(userId, 'resume_version_created');
  return (await getResumeVersion(userId, id))!;
}

export async function listResumeVersions(userId: string): Promise<ResumeVersion[]> {
  const db = getAsyncDb();
  const rows = await db.all<{
    id: string;
    user_id: string;
    target_job_id: string | null;
    version_name: string;
    base_profile_json: string;
    updated_profile_json: string;
    suggestions_json: string;
    missing_keywords_json: string;
    weak_bullet_count: number;
    sections_needing_work_json: string;
    change_history_json: string;
    created_at: string;
    updated_at: string;
    job_title: string | null;
  }>(
    `SELECT rv.*, tj.title as job_title
     FROM resume_versions rv
     LEFT JOIN target_jobs tj ON tj.id = rv.target_job_id
     WHERE rv.user_id = ?
     ORDER BY rv.updated_at DESC`,
    userId
  );

  return rows.map((r) => mapVersionRow(r, r.job_title ?? undefined));
}

export async function getResumeVersion(
  userId: string,
  versionId: string
): Promise<ResumeVersion | null> {
  const db = getAsyncDb();
  const row = await db.get<{
    id: string;
    user_id: string;
    target_job_id: string | null;
    version_name: string;
    base_profile_json: string;
    updated_profile_json: string;
    suggestions_json: string;
    missing_keywords_json: string;
    weak_bullet_count: number;
    sections_needing_work_json: string;
    change_history_json: string;
    created_at: string;
    updated_at: string;
    job_title: string | null;
  }>(
    `SELECT rv.*, tj.title as job_title
     FROM resume_versions rv
     LEFT JOIN target_jobs tj ON tj.id = rv.target_job_id
     WHERE rv.id = ? AND rv.user_id = ?`,
    versionId,
    userId
  );

  if (!row) return null;
  return mapVersionRow(row, row.job_title ?? undefined);
}

export async function applySuggestionAction(
  userId: string,
  versionId: string,
  suggestionId: string,
  status: SuggestionStatus,
  editedText?: string
): Promise<ResumeVersion | null> {
  const version = await getResumeVersion(userId, versionId);
  if (!version) return null;

  const suggestion = version.suggestions.find((s) => s.id === suggestionId);
  if (!suggestion) return null;

  const finalText =
    status === 'edited' && editedText?.trim()
      ? editedText.trim()
      : suggestion.suggestedText;

  suggestion.status = status;
  if (status === 'edited' && editedText?.trim()) {
    suggestion.editedText = editedText.trim();
  }

  const updated = structuredClone(version.updatedProfile);
  if (status === 'accepted' || status === 'edited') {
    if (suggestion.section === 'summary') {
      updated.professionalSummary.summary = finalText;
    } else if (suggestion.section === 'experience' && suggestion.targetId) {
      const [expId, idxStr] = suggestion.targetId.split('::');
      const idx = Number(idxStr);
      const exp = updated.workExperience.find((w) => w.id === expId);
      if (exp && Number.isInteger(idx) && exp.responsibilities[idx] !== undefined) {
        exp.responsibilities[idx] = finalText;
      }
    } else if (suggestion.section === 'projects' && suggestion.targetId) {
      const [projId, part] = suggestion.targetId.split('::');
      const proj = updated.projects.find((p) => p.id === projId);
      if (proj) {
        if (part === 'desc') {
          proj.description = finalText;
        } else {
          const idx = Number(part);
          if (Number.isInteger(idx) && proj.contributions[idx] !== undefined) {
            proj.contributions[idx] = finalText;
          }
        }
      }
    }
  }

  const now = new Date().toISOString();
  const historyEntry: ResumeChangeEntry = {
    id: crypto.randomUUID(),
    timestamp: now,
    action: status,
    section: suggestion.section,
    detail: `${status.toUpperCase()}: ${suggestion.title}`,
  };

  const newHistory = [historyEntry, ...version.changeHistory];
  const db = getAsyncDb();
  await db.run(
    `UPDATE resume_versions
     SET updated_profile_json = ?, suggestions_json = ?, change_history_json = ?, updated_at = ?
     WHERE id = ? AND user_id = ?`,
    JSON.stringify(updated),
    JSON.stringify(version.suggestions),
    JSON.stringify(newHistory),
    now,
    versionId,
    userId
  );

  await invalidateCareerSnapshotAsync(userId, 'resume_version_updated');
  return getResumeVersion(userId, versionId);
}

export async function deleteResumeVersion(userId: string, versionId: string): Promise<boolean> {
  const db = getAsyncDb();
  const res = await db.run(
    'DELETE FROM resume_versions WHERE id = ? AND user_id = ?',
    versionId,
    userId
  );
  if (res.changes > 0) await invalidateCareerSnapshotAsync(userId, 'resume_version_deleted');
  return res.changes > 0;
}

export function exportResumeVersionMarkdown(version: ResumeVersion): string {
  const p = version.updatedProfile;
  const lines: string[] = [];

  lines.push(`# ${p.personalInfo.fullName || 'Candidate Name'}`);
  const contact = [
    p.personalInfo.email,
    p.personalInfo.phone,
    p.personalInfo.location,
    p.personalInfo.linkedinUrl,
    p.personalInfo.githubUrl,
    p.personalInfo.portfolioUrl,
  ].filter(Boolean);
  if (contact.length > 0) lines.push(contact.join(' | '));
  lines.push('');

  if (p.professionalSummary.summary) {
    lines.push('## Professional Summary');
    lines.push(p.professionalSummary.summary);
    lines.push('');
  }

  const skillGroups = [
    ['Languages', p.skills.languages],
    ['Frameworks & Tools', p.skills.frameworks],
    ['Databases', p.skills.databases],
    ['Data & Analytical Tools', p.skills.analyticalTools],
    ['Technical Skills', p.skills.technical],
    ['Soft Skills', p.skills.soft],
  ] as const;
  const nonEmptySkills = skillGroups.filter(([, list]) => list.length > 0);
  if (nonEmptySkills.length > 0) {
    lines.push('## Skills');
    for (const [label, list] of nonEmptySkills) {
      lines.push(`- **${label}:** ${list.join(', ')}`);
    }
    lines.push('');
  }

  if (p.workExperience.length > 0) {
    lines.push('## Work Experience');
    for (const exp of p.workExperience) {
      lines.push(
        `### ${exp.jobTitle}${exp.company ? ` — ${exp.company}` : ''} (${exp.startDate || ''} – ${exp.isCurrent ? 'Present' : exp.endDate || ''})`
      );
      for (const r of exp.responsibilities) lines.push(`- ${r}`);
      for (const a of exp.achievements) lines.push(`- *Achievement:* ${a}`);
      lines.push('');
    }
  }

  if (p.projects.length > 0) {
    lines.push('## Projects');
    for (const proj of p.projects) {
      lines.push(
        `### ${proj.title}${proj.technologies.length > 0 ? ` (${proj.technologies.join(', ')})` : ''}`
      );
      if (proj.description) lines.push(proj.description);
      for (const c of proj.contributions) lines.push(`- ${c}`);
      if (proj.url) lines.push(`Link: ${proj.url}`);
      lines.push('');
    }
  }

  if (p.education.length > 0) {
    lines.push('## Education');
    for (const edu of p.education) {
      lines.push(
        `- **${edu.degree}${edu.specialization ? ` in ${edu.specialization}` : ''}**, ${edu.institution} (${edu.startYear || ''} – ${edu.graduationYear || ''})${edu.grade ? ` — ${edu.grade}` : ''}`
      );
    }
    lines.push('');
  }

  if (p.certifications.length > 0) {
    lines.push('## Certifications');
    for (const c of p.certifications) {
      lines.push(`- ${c.name}${c.issuer ? ` — ${c.issuer}` : ''}${c.issueDate ? ` (${c.issueDate})` : ''}`);
    }
    lines.push('');
  }

  if (p.achievements.length > 0) {
    lines.push('## Achievements');
    for (const a of p.achievements) {
      lines.push(`- ${a.description || a.title}`);
    }
  }

  return lines.join('\n');
}
