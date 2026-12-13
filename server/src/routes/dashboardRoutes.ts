import { Router } from 'express';
import { requireAuth, type AuthenticatedRequest } from '../middleware/authMiddleware.js';
import { getCareerProfile } from '../services/profileService.js';
import { getActiveResumeAsync } from '../services/resumeService.js';
import { getCareerSnapshot } from '../services/careerSnapshotService.js';

export const dashboardRouter = Router();

dashboardRouter.use(requireAuth);

dashboardRouter.get('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const userId = req.user!.id;
    const profile = await getCareerProfile(userId);
    const activeResume = await getActiveResumeAsync(userId);
    const snapshot = await getCareerSnapshot(userId);

    const primaryAction = snapshot.recommendedNextActions[0] ?? null;

    let nextStep = {
      title: 'Upload your resume to get started',
      description:
        'Upload a PDF or DOCX resume to automatically extract your education, skills, projects, and experience into an editable career profile.',
      actionLabel: 'Upload Resume',
      actionPath: '/resume',
    };

    if (activeResume?.processingStatus === 'review_required') {
      nextStep = {
        title: 'Review and confirm your extracted resume data',
        description:
          'Your resume has been processed. Review the extracted fields, fix any missing details, and save your confirmed career profile.',
        actionLabel: 'Review Extracted Profile',
        actionPath: '/resume',
      };
    } else if (profile.completion.percentage < 100) {
      nextStep = {
        title: 'Complete your career profile',
        description:
          profile.completion.recommendations[0] ||
          'Add any missing details to make your career profile complete and ready for future phases.',
        actionLabel: 'Edit Career Profile',
        actionPath: '/profile',
      };
    } else if (primaryAction) {
      nextStep = {
        title: primaryAction.title,
        description: primaryAction.reason,
        actionLabel: primaryAction.cta,
        actionPath: primaryAction.path,
      };
    } else {
      nextStep = {
        title: 'Your Career Profile is up to date',
        description:
          'All core sections are complete. You can update individual sections anytime or replace your resume when you have a newer version.',
        actionLabel: 'View Career Profile',
        actionPath: '/profile',
      };
    }

    const notifications: Array<{ id: string; message: string; type: 'info' | 'warning' | 'success'; path: string }> = [];
    if (activeResume?.processingStatus === 'review_required') {
      notifications.push({
        id: 'review-pending',
        message: `Resume "${activeResume.originalFilename}" extracted — review & confirmation required.`,
        type: 'warning',
        path: '/resume',
      });
    }
    if (profile.completion.percentage < 100 && profile.completion.recommendations.length > 0) {
      notifications.push({
        id: 'profile-incomplete',
        message: profile.completion.recommendations[0],
        type: 'info',
        path: '/profile',
      });
    }

    res.json({
      user: req.user,
      completion: profile.completion,
      lastProfileUpdate: profile.updatedAt,
      activeResume,
      nextStep,
      notifications,
      isNewUser: !activeResume && profile.completion.percentage <= 20,
      intelligenceSummary: {
        version: snapshot.version,
        generatedAt: snapshot.generatedAt,
        freshnessStatus: snapshot.freshnessStatus,
        evidenceSummary: snapshot.evidenceSummary,
        resumeIntelligence: snapshot.resumeIntelligence,
        assessmentSignals: snapshot.assessmentSignals,
        interviewSignals: snapshot.interviewSignals,
        learningSignals: snapshot.learningSignals,
        targetJobsSummary: snapshot.targetJobsSummary,
        outcomeSignals: snapshot.outcomeSignals,
        recommendedNextActions: snapshot.recommendedNextActions,
        roleReadiness: snapshot.roleReadiness,
      },
    });
  } catch (err) {
    next(err);
  }
});
