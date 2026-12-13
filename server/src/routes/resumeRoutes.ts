import { Router } from 'express';
import multer from 'multer';
import { requireAuth, type AuthenticatedRequest } from '../middleware/authMiddleware.js';
import { createRateLimiter } from '../middleware/rateLimit.js';
import {
  getActiveResumeAsync,
  getActiveResumeExtraction,
  removeActiveResume,
  ResumeServiceError,
  uploadAndProcessResume,
} from '../services/resumeService.js';

export const resumeRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 4 * 1024 * 1024 + 128 * 1024, // Slightly over 4 MB so our validator returns a clean error message within Vercel's 4.5 MB limit
  },
});

const uploadRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 25,
  message: 'Too many resume uploads. Please wait a few minutes and try again.',
});

resumeRouter.use(requireAuth);

resumeRouter.get('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const userId = req.user!.id;
    const extraction = await getActiveResumeExtraction(userId);
    if (extraction) {
      res.json(extraction);
      return;
    }
    const resume = await getActiveResumeAsync(userId);
    res.json({ resume, extractedProfile: null, warnings: [] });
  } catch (err) {
    next(err);
  }
});

resumeRouter.post('/upload', uploadRateLimiter, (req: AuthenticatedRequest, res) => {
  upload.single('resume')(req, res, async (multerErr) => {
    if (multerErr) {
      if (multerErr instanceof multer.MulterError && multerErr.code === 'LIMIT_FILE_SIZE') {
        res.status(400).json({
          error: 'File size exceeds the 4 MB limit.',
          stage: 'upload_failed',
        });
        return;
      }
      res.status(400).json({
        error: 'Failed to receive the uploaded file.',
        stage: 'upload_failed',
      });
      return;
    }

    if (!req.file) {
      res.status(400).json({
        error: 'Please select a PDF or DOCX resume file to upload.',
        stage: 'upload_failed',
      });
      return;
    }

    try {
      const result = await uploadAndProcessResume(
        req.user!.id,
        req.file.originalname,
        req.file.buffer
      );
      res.status(201).json(result);
    } catch (err) {
      if (err instanceof ResumeServiceError) {
        res.status(err.statusCode).json({
          error: err.message,
          stage: err.stage,
        });
        return;
      }
      res.status(500).json({
        error: 'An unexpected error occurred while processing your resume.',
        stage: 'processing_failed',
      });
    }
  });
});

resumeRouter.delete('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const removed = await removeActiveResume(req.user!.id);
    res.json({ removed });
  } catch (err) {
    next(err);
  }
});
