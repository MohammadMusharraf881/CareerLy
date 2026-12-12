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
  requireAuth,
  SESSION_COOKIE_NAME,
  type AuthenticatedRequest,
} from '../middleware/authMiddleware.js';

export const authRouter = Router();

const registerSchema = z.object({
  fullName: z.string().min(1, 'Full name is required'),
  email: z.string().min(1, 'Email is required'),
  password: z.string().min(1, 'Password is required'),
  confirmPassword: z.string().min(1, 'Confirm password is required'),
  termsAccepted: z.boolean(),
});

const loginSchema = z.object({
  email: z.string().min(1, 'Email is required'),
  password: z.string().min(1, 'Password is required'),
  rememberMe: z.boolean().optional(),
});

function setSessionCookie(res: import('express').Response, token: string, expiresAt: string, rememberMe: boolean) {
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    ...(rememberMe ? { expires: new Date(expiresAt) } : {}),
  });
}

authRouter.post('/register', async (req, res) => {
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
    res.status(500).json({ error: 'Unable to create account right now. Please try again.' });
  }
});

authRouter.post('/login', async (req, res) => {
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
    res.status(500).json({ error: 'Unable to log in right now. Please try again.' });
  }
});

authRouter.post('/logout', (req: AuthenticatedRequest, res) => {
  const token = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  if (token) {
    deleteSessionByToken(token);
  }
  res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
  res.json({ ok: true });
});

authRouter.get('/me', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ user: req.user });
});

authRouter.patch('/account', requireAuth, (req: AuthenticatedRequest, res) => {
  const schema = z.object({ fullName: z.string().min(1, 'Full name is required') });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid input.' });
    return;
  }

  try {
    const user = updateAccountDetails(req.user!.id, parsed.data.fullName);
    res.json({ user });
  } catch (err) {
    if (err instanceof AuthError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: 'Failed to update account details.' });
  }
});

authRouter.delete('/account', requireAuth, async (req: AuthenticatedRequest, res) => {
  const schema = z.object({ password: z.string().min(1, 'Password is required to confirm deletion') });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Password is required.' });
    return;
  }

  try {
    await deleteUserAccount(req.user!.id, parsed.data.password);
    res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
    res.json({ ok: true });
  } catch (err) {
    if (err instanceof AuthError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: 'Failed to delete account.' });
  }
});
