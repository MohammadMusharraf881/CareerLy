import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthenticatedRequest } from '../middleware/authMiddleware.js';
import { getCareerProfile, saveCareerProfile } from '../services/profileService.js';
import type { CareerProfileData } from '../types/index.js';

export const profileRouter = Router();

profileRouter.use(requireAuth);

const provenanceEnum = z.enum(['extracted', 'confirmed', 'manual']).optional();

const profileSchema = z.object({
  careerStage: z.enum([
    'student_fresher',
    'entry_level',
    'working_professional',
    'experienced_professional',
    'career_switcher',
  ]),
  personalInfo: z.object({
    fullName: z.string(),
    email: z.string(),
    phone: z.string().default(''),
    location: z.string().default(''),
    linkedinUrl: z.string().default(''),
    githubUrl: z.string().default(''),
    portfolioUrl: z.string().default(''),
    source: provenanceEnum,
    needsReview: z.boolean().optional(),
  }),
  professionalSummary: z.object({
    summary: z.string().default(''),
    careerObjective: z.string().default(''),
    source: provenanceEnum,
    needsReview: z.boolean().optional(),
  }),
  education: z.array(
    z.object({
      id: z.string(),
      institution: z.string(),
      degree: z.string(),
      specialization: z.string().default(''),
      startYear: z.string().default(''),
      graduationYear: z.string().default(''),
      grade: z.string().default(''),
      source: provenanceEnum,
      needsReview: z.boolean().optional(),
    })
  ),
  workExperience: z.array(
    z.object({
      id: z.string(),
      company: z.string(),
      jobTitle: z.string(),
      employmentType: z.string().default(''),
      startDate: z.string().default(''),
      endDate: z.string().default(''),
      isCurrent: z.boolean().default(false),
      responsibilities: z.array(z.string()).default([]),
      achievements: z.array(z.string()).default([]),
      source: provenanceEnum,
      needsReview: z.boolean().optional(),
    })
  ),
  skills: z.object({
    technical: z.array(z.string()).default([]),
    languages: z.array(z.string()).default([]),
    frameworks: z.array(z.string()).default([]),
    databases: z.array(z.string()).default([]),
    analyticalTools: z.array(z.string()).default([]),
    soft: z.array(z.string()).default([]),
    source: provenanceEnum,
    needsReview: z.boolean().optional(),
  }),
  projects: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      description: z.string().default(''),
      technologies: z.array(z.string()).default([]),
      url: z.string().default(''),
      contributions: z.array(z.string()).default([]),
      source: provenanceEnum,
      needsReview: z.boolean().optional(),
    })
  ),
  certifications: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      issuer: z.string().default(''),
      issueDate: z.string().default(''),
      credentialUrl: z.string().default(''),
      source: provenanceEnum,
      needsReview: z.boolean().optional(),
    })
  ),
  achievements: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      category: z.enum(['award', 'achievement', 'publication', 'extracurricular']).default('achievement'),
      description: z.string().default(''),
      source: provenanceEnum,
      needsReview: z.boolean().optional(),
    })
  ),
});

profileRouter.get('/', async (req: AuthenticatedRequest, res) => {
  const profile = await getCareerProfile(req.user!.id);
  res.json({ profile });
});

profileRouter.put('/', async (req: AuthenticatedRequest, res) => {
  const markResumeSaved = Boolean(req.body?.markResumeSaved);
  const candidate = req.body?.profile ?? req.body;
  const parsed = profileSchema.safeParse(candidate);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Invalid profile data.',
    });
    return;
  }

  const saved = await saveCareerProfile(
    req.user!.id,
    parsed.data as CareerProfileData,
    markResumeSaved
  );
  res.json({ profile: saved });
});
