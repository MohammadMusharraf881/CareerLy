import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import fs from 'node:fs';
import path from 'node:path';
import { authRouter } from './routes/authRoutes.js';
import { resumeRouter } from './routes/resumeRoutes.js';
import { profileRouter } from './routes/profileRoutes.js';
import { dashboardRouter } from './routes/dashboardRoutes.js';
import { jobRouter } from './routes/jobRoutes.js';
import { resumeImprovementRouter } from './routes/resumeImprovementRoutes.js';
import { roadmapRouter } from './routes/roadmapRoutes.js';
import { interviewRouter } from './routes/interviewRoutes.js';
import { assessmentRouter } from './routes/assessmentRoutes.js';
import { prepRouter } from './routes/prepRoutes.js';
import { discoveryRouter } from './routes/discoveryRoutes.js';
import { intelligenceRouter } from './routes/intelligenceRoutes.js';
import { ecosystemRouter } from './routes/ecosystemRoutes.js';
import { getIntegrationStatus } from './config/env.js';
import { getApiUsageSummary } from './services/aiProviderService.js';
import { requireAuth, type AuthenticatedRequest } from './middleware/authMiddleware.js';

export function createApp() {
  const app = express();

  app.use(
    cors({
      origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
      credentials: true,
    })
  );
  app.use(cookieParser());
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'careerly-api' });
  });

  app.get('/api/health/integrations', (_req, res) => {
    res.json(getIntegrationStatus());
  });

  app.get('/api/health/usage', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json(getApiUsageSummary(req.user!.id));
  });

  app.use('/api/auth', authRouter);
  app.use('/api/resume', resumeRouter);
  app.use('/api/profile', profileRouter);
  app.use('/api/dashboard', dashboardRouter);
  app.use('/api/jobs', jobRouter);
  app.use('/api/resume-improvement', resumeImprovementRouter);
  app.use('/api/roadmaps', roadmapRouter);
  app.use('/api/interviews', interviewRouter);
  app.use('/api/assessments', assessmentRouter);
  app.use('/api/prep', prepRouter);
  app.use('/api/discovery', discoveryRouter);
  app.use('/api/intelligence', intelligenceRouter);
  app.use('/api/ecosystem', ecosystemRouter);

  const clientDist = path.resolve(process.cwd(), '../client/dist');
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) return next();
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const message = err instanceof Error ? err.message : 'Internal server error';
    res.status(500).json({ error: message });
  });

  return app;
}
