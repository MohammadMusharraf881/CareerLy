import crypto from 'node:crypto';
import { getAsyncDb } from '../db/dbAdapter.js';
import { getCareerProfile } from './profileService.js';
import { collectUserSkillSet } from './jobService.js';
import { ROLE_SKILL_BENCHMARKS } from './skillNormalization.js';
import { getConfig } from '../config/env.js';
import { invalidateCareerSnapshotAsync } from './snapshotInvalidation.js';

export interface PortfolioVisibility {
  showSummary: boolean;
  showExperience: boolean;
  showProjects: boolean;
  showSkills: boolean;
  showEducation: boolean;
  showCertifications: boolean;
  showAchievements: boolean;
}

const DEFAULT_VISIBILITY: PortfolioVisibility = {
  showSummary: true,
  showExperience: true,
  showProjects: true,
  showSkills: true,
  showEducation: true,
  showCertifications: true,
  showAchievements: true,
};

export async function getPortfolioSettings(userId: string) {
  const db = getAsyncDb();
  const row = await db.get<Record<string, unknown>>(
    'SELECT * FROM career_portfolios WHERE user_id = ?',
    userId
  );

  if (!row) {
    const profile = await getCareerProfile(userId);
    const baseSlug = (profile.personalInfo.fullName || 'user')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const slug = `${baseSlug || 'careerly'}-${userId.slice(0, 6)}`;
    const now = new Date().toISOString();

    await db.run(
      `INSERT INTO career_portfolios (user_id, slug, headline, is_public, visibility_json, updated_at)
       VALUES (?, ?, ?, 0, ?, ?)`,
      userId,
      slug,
      '',
      JSON.stringify(DEFAULT_VISIBILITY),
      now
    );

    return {
      userId,
      slug,
      headline: '',
      isPublic: false,
      visibility: DEFAULT_VISIBILITY,
      updatedAt: now,
    };
  }

  return {
    userId: String(row.user_id),
    slug: String(row.slug),
    headline: String(row.headline || ''),
    isPublic: Number(row.is_public) === 1,
    visibility: JSON.parse(String(row.visibility_json)) as PortfolioVisibility,
    updatedAt: String(row.updated_at),
  };
}

export async function updatePortfolioSettings(
  userId: string,
  input: {
    slug?: string;
    headline?: string;
    isPublic?: boolean;
    visibility?: Partial<PortfolioVisibility>;
  }
) {
  const current = await getPortfolioSettings(userId);
  const cleanSlug = input.slug
    ? input.slug
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/^-|-$/g, '')
    : current.slug;

  const nextVis: PortfolioVisibility = {
    ...current.visibility,
    ...(input.visibility ?? {}),
  };
  const now = new Date().toISOString();
  const db = getAsyncDb();

  await db.run(
    `UPDATE career_portfolios
     SET slug = ?, headline = ?, is_public = ?, visibility_json = ?, updated_at = ?
     WHERE user_id = ?`,
    cleanSlug || current.slug,
    input.headline !== undefined ? input.headline.trim() : current.headline,
    input.isPublic !== undefined ? (input.isPublic ? 1 : 0) : current.isPublic ? 1 : 0,
    JSON.stringify(nextVis),
    now,
    userId
  );

  return getPortfolioSettings(userId);
}

export async function getPublicPortfolioBySlug(slug: string) {
  const db = getAsyncDb();
  const row = await db.get<Record<string, unknown>>(
    'SELECT * FROM career_portfolios WHERE slug = ? AND is_public = 1',
    slug
  );

  if (!row) return null;

  const userId = String(row.user_id);
  const profile = await getCareerProfile(userId);
  const vis = JSON.parse(String(row.visibility_json)) as PortfolioVisibility;

  // Strictly expose ONLY selected public showcase sections — never private applications, interviews, or analytics
  return {
    slug: String(row.slug),
    headline: String(row.headline || ''),
    fullName: profile.personalInfo.fullName,
    location: profile.personalInfo.location,
    links: {
      linkedinUrl: profile.personalInfo.linkedinUrl,
      githubUrl: profile.personalInfo.githubUrl,
      portfolioUrl: profile.personalInfo.portfolioUrl,
    },
    summary: vis.showSummary ? profile.professionalSummary.summary : null,
    workExperience: vis.showExperience ? profile.workExperience : null,
    projects: vis.showProjects ? profile.projects : null,
    skills: vis.showSkills ? profile.skills : null,
    education: vis.showEducation ? profile.education : null,
    certifications: vis.showCertifications ? profile.certifications : null,
    achievements: vis.showAchievements ? profile.achievements : null,
    updatedAt: String(row.updated_at),
  };
}

// ==========================================
// External Learning Resources (Feature E)
// ==========================================

export interface OfficialLearningResource {
  id: string;
  skill: string;
  title: string;
  provider: string;
  url: string;
  type: 'Official Documentation' | 'Open Courseware' | 'Interactive Guide';
  isPartner: boolean;
}

export const OFFICIAL_LEARNING_RESOURCES: OfficialLearningResource[] = [
  {
    id: 'res-python-docs',
    skill: 'Python',
    title: 'The Python Official Tutorial',
    provider: 'Python Software Foundation',
    url: 'https://docs.python.org/3/tutorial/',
    type: 'Official Documentation',
    isPartner: false,
  },
  {
    id: 'res-postgres-docs',
    skill: 'SQL',
    title: 'PostgreSQL SQL Language Tutorial',
    provider: 'PostgreSQL Global Development Group',
    url: 'https://www.postgresql.org/docs/current/tutorial-sql.html',
    type: 'Official Documentation',
    isPartner: false,
  },
  {
    id: 'res-powerbi-learn',
    skill: 'Power BI',
    title: 'Get started with Microsoft Power BI',
    provider: 'Microsoft Learn',
    url: 'https://learn.microsoft.com/en-us/training/powerplatform/power-bi',
    type: 'Interactive Guide',
    isPartner: false,
  },
  {
    id: 'res-react-docs',
    skill: 'React',
    title: 'React Official Quick Start & Thinking in React',
    provider: 'React Docs',
    url: 'https://react.dev/learn',
    type: 'Official Documentation',
    isPartner: false,
  },
  {
    id: 'res-ts-handbook',
    skill: 'TypeScript',
    title: 'The TypeScript Handbook',
    provider: 'TypeScript',
    url: 'https://www.typescriptlang.org/docs/handbook/intro.html',
    type: 'Official Documentation',
    isPartner: false,
  },
  {
    id: 'res-mdn-web',
    skill: 'JavaScript',
    title: 'MDN JavaScript Guide',
    provider: 'MDN Web Docs',
    url: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide',
    type: 'Official Documentation',
    isPartner: false,
  },
  {
    id: 'res-fcc-data',
    skill: 'Data Analysis',
    title: 'Data Analysis with Python Curriculum',
    provider: 'freeCodeCamp',
    url: 'https://www.freecodecamp.org/learn/data-analysis-with-python/',
    type: 'Open Courseware',
    isPartner: false,
  },
  {
    id: 'res-docker-docs',
    skill: 'Docker',
    title: 'Docker Official Get Started Guide',
    provider: 'Docker Docs',
    url: 'https://docs.docker.com/get-started/',
    type: 'Official Documentation',
    isPartner: false,
  },
];

export async function listLearningResourcesWithProgress(userId: string) {
  const db = getAsyncDb();
  const rows = await db.all<Record<string, unknown>>(
    'SELECT * FROM learning_resource_progress WHERE user_id = ?',
    userId
  );

  const progressMap = new Map<string, { completed: boolean; evidenceNote: string }>();
  for (const r of rows) {
    progressMap.set(String(r.resource_id), {
      completed: Number(r.completed) === 1,
      evidenceNote: String(r.evidence_note || ''),
    });
  }

  return OFFICIAL_LEARNING_RESOURCES.map((res) => ({
    ...res,
    completed: progressMap.get(res.id)?.completed ?? false,
    evidenceNote: progressMap.get(res.id)?.evidenceNote ?? '',
  }));
}

export async function toggleLearningResourceProgress(
  userId: string,
  resourceId: string,
  completed: boolean,
  evidenceNote = ''
) {
  const resource = OFFICIAL_LEARNING_RESOURCES.find((r) => r.id === resourceId);
  if (!resource) return null;

  const db = getAsyncDb();
  const now = new Date().toISOString();
  await db.run(
    `INSERT INTO learning_resource_progress (id, user_id, resource_id, skill, title, url, provider, completed, evidence_note, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, resource_id) DO UPDATE SET
       completed = excluded.completed,
       evidence_note = excluded.evidence_note,
       updated_at = excluded.updated_at`,
    crypto.randomUUID(),
    userId,
    resource.id,
    resource.skill,
    resource.title,
    resource.url,
    resource.provider,
    completed ? 1 : 0,
    evidenceNote.trim(),
    now
  );

  await invalidateCareerSnapshotAsync(userId, 'learning_resource_toggled');
  return listLearningResourcesWithProgress(userId);
}

// ==========================================
// Career Transition Planner (Feature G)
// ==========================================

export async function createTransitionPlan(
  userId: string,
  input: { transitionType: string; currentRole: string; targetRole: string }
) {
  const profile = await getCareerProfile(userId);
  const userSkills = collectUserSkillSet(profile);
  const targetBench = ROLE_SKILL_BENCHMARKS[input.targetRole] ?? [
    'SQL',
    'Python',
    'Communication',
    'Problem Solving',
  ];
  const currentBench = ROLE_SKILL_BENCHMARKS[input.currentRole] ?? [];

  const transferableSkills = targetBench.filter(
    (s) =>
      userSkills.has(s.toLowerCase()) ||
      currentBench.some((cs) => cs.toLowerCase() === s.toLowerCase())
  );
  const missingSkills = targetBench.filter((s) => !userSkills.has(s.toLowerCase()));

  const recommendedProjects = missingSkills.slice(0, 2).map(
    (s) => `Build a practical ${input.targetRole} mini-project demonstrating ${s} and document your methodology.`
  );
  if (recommendedProjects.length === 0) {
    recommendedProjects.push(
      `Build an end-to-end capstone portfolio project tailored to ${input.targetRole} interviews.`
    );
  }

  const milestones = [
    `Audit transferable strengths from ${input.currentRole} (${transferableSkills.join(', ') || 'communication & domain knowledge'})`,
    ...missingSkills.slice(0, 3).map((s) => `Complete foundational practice & exercise in ${s}`),
    `Publish 1–2 ${input.targetRole} projects to your Career Portfolio`,
    `Complete 2 role-specific Mock Interviews for ${input.targetRole}`,
  ];

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const db = getAsyncDb();

  await db.run(
    `INSERT INTO transition_plans (
      id, user_id, transition_type, "current_role", target_role,
      transferable_skills_json, missing_skills_json, recommended_projects_json, milestones_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    userId,
    input.transitionType,
    input.currentRole.trim(),
    input.targetRole.trim(),
    JSON.stringify(transferableSkills),
    JSON.stringify(missingSkills),
    JSON.stringify(recommendedProjects),
    JSON.stringify(milestones),
    now
  );

  await invalidateCareerSnapshotAsync(userId, 'transition_plan_created');
  return (await listTransitionPlans(userId)).find((p) => p.id === id)!;
}

export async function listTransitionPlans(userId: string) {
  const db = getAsyncDb();
  const rows = await db.all<Record<string, unknown>>(
    'SELECT * FROM transition_plans WHERE user_id = ? ORDER BY created_at DESC',
    userId
  );

  return rows.map((r) => ({
    id: String(r.id),
    userId: String(r.user_id),
    transitionType: String(r.transition_type),
    currentRole: String(r.current_role),
    targetRole: String(r.target_role),
    transferableSkills: JSON.parse(String(r.transferable_skills_json)) as string[],
    missingSkills: JSON.parse(String(r.missing_skills_json)) as string[],
    recommendedProjects: JSON.parse(String(r.recommended_projects_json)) as string[],
    milestones: JSON.parse(String(r.milestones_json)) as string[],
    createdAt: String(r.created_at),
  }));
}

export async function deleteTransitionPlan(userId: string, planId: string): Promise<boolean> {
  const db = getAsyncDb();
  const res = await db.run('DELETE FROM transition_plans WHERE id = ? AND user_id = ?', planId, userId);
  if (res.changes > 0) await invalidateCareerSnapshotAsync(userId, 'transition_plan_deleted');
  return res.changes > 0;
}

export async function searchYouTubeLearningResources(topic: string): Promise<{
  configured: boolean;
  videos: Array<{ id: string; title: string; channel: string; url: string; publishedAt: string }>;
  notice?: string;
}> {
  const cfg = getConfig();
  if (!cfg.youtubeApiKey) {
    return {
      configured: false,
      videos: [],
      notice: 'Add YOUTUBE_API_KEY in .env to fetch live YouTube tutorials for your skill gaps.',
    };
  }

  try {
    const url = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=6&q=${encodeURIComponent(
      `${topic} tutorial`
    )}&key=${encodeURIComponent(cfg.youtubeApiKey)}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(7000) });
    if (!res.ok) {
      return {
        configured: true,
        videos: [],
        notice: `YouTube API returned status ${res.status}. Check your YOUTUBE_API_KEY or quota.`,
      };
    }
    const data = (await res.json()) as {
      items?: Array<{
        id?: { videoId?: string };
        snippet?: { title?: string; channelTitle?: string; publishedAt?: string };
      }>;
    };
    const videos = (data.items ?? [])
      .filter((item) => Boolean(item.id?.videoId))
      .map((item) => ({
        id: item.id!.videoId!,
        title: item.snippet?.title ?? 'Tutorial Video',
        channel: item.snippet?.channelTitle ?? 'YouTube',
        url: `https://www.youtube.com/watch?v=${item.id!.videoId!}`,
        publishedAt: item.snippet?.publishedAt ?? '',
      }));
    return { configured: true, videos };
  } catch {
    return {
      configured: true,
      videos: [],
      notice: 'Unable to reach YouTube Data API right now.',
    };
  }
}
