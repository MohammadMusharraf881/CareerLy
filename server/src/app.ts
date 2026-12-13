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

function parseAllowedOrigins(): string[] {
  const raw = process.env.CLIENT_ORIGIN || 'http://localhost:5173';
  const origins = raw
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  if (process.env.VERCEL_URL) {
    origins.push(`https://${process.env.VERCEL_URL.replace(/^https?:\/\//, '')}`);
  }
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    origins.push(`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL.replace(/^https?:\/\//, '')}`);
  }
  return Array.from(new Set(origins));
}

export function createApp() {
  const app = express();
  app.disable('x-powered-by');

  const allowedOrigins = parseAllowedOrigins();
  const isProd = process.env.NODE_ENV === 'production' || process.env.VERCEL === '1';
  if (isProd) {
    app.set('trust proxy', 1);
  }

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(self), geolocation=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    if (isProd) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes(origin)) {
          callback(null, true);
        } else {
          callback(null, false);
        }
      },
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

  app.get('/api/health/usage', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(await getApiUsageSummary(req.user!.id));
    } catch (err) {
      next(err);
    }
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
    if (err instanceof SyntaxError && 'status' in err && (err as { status?: number }).status === 400) {
      res.status(400).json({ error: 'Invalid JSON request body.' });
      return;
    }
    if (typeof err === 'object' && err !== null && 'type' in err && (err as { type?: string }).type === 'entity.too.large') {
      res.status(413).json({ error: 'Request payload is too large.' });
      return;
    }
    if (process.env.NODE_ENV !== 'test') {
      console.error('[server-error]', err instanceof Error ? err.name : 'UnknownError');
    }
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}
