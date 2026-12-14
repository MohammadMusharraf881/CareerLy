import { Router } from 'express';
import { z } from 'zod';
import {
  AuthError,
  deleteSessionByToken,
  deleteUserAccount,
  loginUser,
  registerUser,
  updateAccountDetails,
} from '../services/authService.js';
import {
  extractSessionToken,
  getSessionCookieOptions,
  requireAuth,
  SESSION_COOKIE_NAME,
  type AuthenticatedRequest,
} from '../middleware/authMiddleware.js';
import { createRateLimiter } from '../middleware/rateLimit.js';

export const authRouter = Router();

const authRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 40,
  message: 'Too many authentication attempts. Please try again in a few minutes.',
});

const registerSchema = z.object({
  fullName: z.string().min(1, 'Full name is required').max(120, 'Full name is too long'),
  email: z.string().min(1, 'Email is required').max(254, 'Email is too long'),
  password: z.string().min(1, 'Password is required').max(128, 'Password is too long'),
  confirmPassword: z.string().min(1, 'Confirm password is required').max(128, 'Password is too long'),
  termsAccepted: z.boolean(),
});

const loginSchema = z.object({
  email: z.string().min(1, 'Email is required').max(254, 'Email is too long'),
  password: z.string().min(1, 'Password is required').max(128, 'Password is too long'),
  rememberMe: z.boolean().optional(),
});

function sanitizeErrorMessage(msg: string): string {
  return msg
    .replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, '[REDACTED_DB_URL]')
    .replace(/(password|secret|token|key)=[^\s&'"]+/gi, '$1=[REDACTED]')
    .slice(0, 240);
}

function logAuthRouteError(action: string, err: unknown): void {
  const e = (err && typeof err === 'object' ? err : {}) as {
    name?: string;
    code?: string;
    errno?: string | number;
    syscall?: string;
    severity?: string;
    table?: string;
    constraint?: string;
    message?: string;
  };
  console.error(`[auth-error] ${action}`, {
    name: e.name || 'Error',
    code: e.code || null,
    errno: e.errno ?? null,
    syscall: e.syscall || null,
    severity: e.severity || null,
    table: e.table || null,
    constraint: e.constraint || null,
    message: typeof e.message === 'string' ? sanitizeErrorMessage(e.message) : null,
  });
}

function setSessionCookie(res: import('express').Response, token: string, expiresAt: string, rememberMe: boolean) {
  res.cookie(SESSION_COOKIE_NAME, token, {
    ...getSessionCookieOptions(),
    ...(rememberMe ? { expires: new Date(expiresAt) } : {}),
  });
}

authRouter.post('/register', authRateLimiter, async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration input.' });
    return;
  }

  try {
    const result = await registerUser(parsed.data);
    setSessionCookie(res, result.token, result.expiresAt, false);
    res.status(201).json({ user: result.user });
  } catch (err) {
    if (err instanceof AuthError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    const pgCode = (err as { code?: string } | null)?.code;
    if (pgCode === '23505') {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }
    logAuthRouteError('register', err);
    res.status(500).json({ error: 'Unable to create account right now. Please try again.' });
  }
});

authRouter.post('/login', authRateLimiter, async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Email and password are required.' });
    return;
  }

  try {
    const result = await loginUser(parsed.data);
    setSessionCookie(res, result.token, result.expiresAt, result.rememberMe);
    res.json({ user: result.user });
  } catch (err) {
    if (err instanceof AuthError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    logAuthRouteError('login', err);
    res.status(500).json({ error: 'Unable to log in right now. Please try again.' });
  }
});

authRouter.post('/logout', async (req: AuthenticatedRequest, res) => {
  const token = extractSessionToken(req);
  if (token) {
    await deleteSessionByToken(token);
  }
  res.clearCookie(SESSION_COOKIE_NAME, getSessionCookieOptions());
  res.json({ ok: true });
});

authRouter.get('/me', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ user: req.user });
});

authRouter.patch('/account', requireAuth, async (req: AuthenticatedRequest, res) => {
  const schema = z.object({ fullName: z.string().min(1, 'Full name is required').max(120, 'Full name is too long') });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid input.' });
    return;
  }

  try {
    const user = await updateAccountDetails(req.user!.id, parsed.data.fullName);
    res.json({ user });
  } catch (err) {
    if (err instanceof AuthError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    logAuthRouteError('updateAccount', err);
    res.status(500).json({ error: 'Failed to update account details.' });
  }
});

authRouter.delete('/account', requireAuth, async (req: AuthenticatedRequest, res) => {
  const schema = z.object({ password: z.string().min(1, 'Password is required to confirm deletion').max(128) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Password is required.' });
    return;
  }

  try {
    await deleteUserAccount(req.user!.id, parsed.data.password);
    res.clearCookie(SESSION_COOKIE_NAME, getSessionCookieOptions());
    res.json({ ok: true });
  } catch (err) {
    if (err instanceof AuthError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    logAuthRouteError('deleteAccount', err);
    res.status(500).json({ error: 'Failed to delete account.' });
  }
});
