import type { Request, Response, NextFunction } from 'express';
import { getUserBySessionToken } from '../services/authService.js';
import type { User } from '../types/index.js';

export const SESSION_COOKIE_NAME = 'careerly_session';

export function getSessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production' || process.env.VERCEL === '1',
    path: '/',
  };
}

export function extractSessionToken(req: Request): string | undefined {
  const cookieToken = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const authHeader = req.headers.authorization;
  const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;
  return cookieToken || bearerToken || undefined;
}

export interface AuthenticatedRequest extends Request {
  user?: User;
  sessionToken?: string;
}

export async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  const token = extractSessionToken(req);

  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please log in.' });
    return;
  }

  try {
    const user = await getUserBySessionToken(token);
    if (!user) {
      res.clearCookie(SESSION_COOKIE_NAME, getSessionCookieOptions());
      res.status(401).json({ error: 'Your session has expired or is invalid. Please log in again.' });
      return;
    }

    req.user = user;
    req.sessionToken = token;
    next();
  } catch (err) {
    next(err);
  }
}
