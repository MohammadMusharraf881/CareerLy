import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getUploadsDir } from '../db/database.js';
import { getAsyncDb, type AsyncDb } from '../db/dbAdapter.js';
import type { User, CareerProfileData } from '../types/index.js';

const SCRYPT_KEYLEN = 64;

export function hashPassword(password: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(password, salt, SCRYPT_KEYLEN, (err, derivedKey) => {
      if (err) return reject(err);
      resolve(`${salt}:${derivedKey.toString('hex')}`);
    });
  });
}

export function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const [salt, keyHex] = storedHash.split(':');
    if (!salt || !keyHex) return resolve(false);
    const keyBuf = Buffer.from(keyHex, 'hex');
    crypto.scrypt(password, salt, SCRYPT_KEYLEN, (err, derivedKey) => {
      if (err) return reject(err);
      if (keyBuf.length !== derivedKey.length) return resolve(false);
      resolve(crypto.timingSafeEqual(keyBuf, derivedKey));
    });
  });
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function createEmptyProfile(fullName: string, email: string): CareerProfileData {
  return {
    careerStage: 'entry_level',
    personalInfo: {
      fullName,
      email,
      phone: '',
      location: '',
      linkedinUrl: '',
      githubUrl: '',
      portfolioUrl: '',
      source: 'manual',
    },
    professionalSummary: {
      summary: '',
      careerObjective: '',
      source: 'manual',
    },
    education: [],
    workExperience: [],
    skills: {
      technical: [],
      languages: [],
      frameworks: [],
      databases: [],
      analyticalTools: [],
      soft: [],
      source: 'manual',
    },
    projects: [],
    certifications: [],
    achievements: [],
  };
}

export class AuthError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

export async function registerUser(input: {
  fullName: string;
  email: string;
  password: string;
  confirmPassword: string;
  termsAccepted: boolean;
}): Promise<{ user: User; token: string; expiresAt: string }> {
  const fullName = input.fullName.trim();
  const email = input.email.trim().toLowerCase();

  if (fullName.length < 2) {
    throw new AuthError('Full name must be at least 2 characters.', 400);
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new AuthError('Please enter a valid email address.', 400);
  }
  if (input.password.length < 8) {
    throw new AuthError('Password must be at least 8 characters long.', 400);
  }
  if (!/[A-Z]/.test(input.password) || !/[a-z]/.test(input.password) || !/[0-9]/.test(input.password)) {
    throw new AuthError('Password must include uppercase, lowercase, and a number.', 400);
  }
  if (input.password !== input.confirmPassword) {
    throw new AuthError('Passwords do not match.', 400);
  }
  if (!input.termsAccepted) {
    throw new AuthError('You must accept the Terms of Service and Privacy Policy.', 400);
  }

  const db = getAsyncDb();
  const existing = await db.get<{ id: string }>('SELECT id FROM users WHERE email = ?', email);
  if (existing) {
    throw new AuthError('An account with this email already exists.', 409);
  }

  const userId = crypto.randomUUID();
  const now = new Date().toISOString();
  const passwordHash = await hashPassword(input.password);
  const initialProfile = createEmptyProfile(fullName, email);

  const session = await db.transaction(async (tx) => {
    await tx.run(
      `INSERT INTO users (id, full_name, email, password_hash, terms_accepted_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      userId,
      fullName,
      email,
      passwordHash,
      now,
      now,
      now
    );

    await tx.run(
      `INSERT INTO career_profiles (user_id, career_stage, profile_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?)`,
      userId,
      initialProfile.careerStage,
      JSON.stringify(initialProfile),
      now,
      now
    );

    return createSession(userId, false, tx);
  });

  return {
    user: { id: userId, fullName, email, createdAt: now, updatedAt: now },
    token: session.token,
    expiresAt: session.expiresAt,
  };
}

export async function loginUser(input: {
  email: string;
  password: string;
  rememberMe?: boolean;
}): Promise<{ user: User; token: string; expiresAt: string; rememberMe: boolean }> {
  const email = input.email.trim().toLowerCase();
  const db = getAsyncDb();

  const row = await db.get<{
    id: string;
    full_name: string;
    email: string;
    password_hash: string;
    created_at: string;
    updated_at: string;
  }>('SELECT id, full_name, email, password_hash, created_at, updated_at FROM users WHERE email = ?', email);

  if (!row) {
    throw new AuthError('Invalid email or password.', 401);
  }

  const valid = await verifyPassword(input.password, row.password_hash);
  if (!valid) {
    throw new AuthError('Invalid email or password.', 401);
  }

  const rememberMe = Boolean(input.rememberMe);
  const session = await createSession(row.id, rememberMe);

  return {
    user: {
      id: row.id,
      fullName: row.full_name,
      email: row.email,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    },
    token: session.token,
    expiresAt: session.expiresAt,
    rememberMe,
  };
}

export async function createSession(
  userId: string,
  rememberMe: boolean,
  tx?: AsyncDb
): Promise<{ token: string; expiresAt: string }> {
  const db = tx ?? getAsyncDb();
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(token);
  const now = new Date();
  const ttlMs = rememberMe ? 30 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
  const expiresAt = new Date(now.getTime() + ttlMs).toISOString();

  await db.run(
    `INSERT INTO sessions (id, user_id, token_hash, remember_me, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    crypto.randomUUID(),
    userId,
    tokenHash,
    rememberMe ? 1 : 0,
    expiresAt,
    now.toISOString()
  );

  return { token, expiresAt };
}

export async function getUserBySessionToken(token: string): Promise<User | null> {
  if (!token) return null;
  const db = getAsyncDb();
  const tokenHash = hashSessionToken(token);

  const row = await db.get<{
    session_id: string;
    expires_at: string;
    id: string;
    full_name: string;
    email: string;
    created_at: string;
    updated_at: string;
  }>(
    `SELECT s.id as session_id, s.expires_at, u.id, u.full_name, u.email, u.created_at, u.updated_at
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ?`,
    tokenHash
  );

  if (!row) return null;

  if (new Date(row.expires_at).getTime() <= Date.now()) {
    await db.run('DELETE FROM sessions WHERE id = ?', row.session_id);
    return null;
  }

  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function deleteSessionByToken(token: string): Promise<void> {
  if (!token) return;
  const db = getAsyncDb();
  const tokenHash = hashSessionToken(token);
  await db.run('DELETE FROM sessions WHERE token_hash = ?', tokenHash);
}

export async function updateAccountDetails(userId: string, fullName: string): Promise<User> {
  const trimmed = fullName.trim();
  if (trimmed.length < 2) {
    throw new AuthError('Full name must be at least 2 characters.', 400);
  }
  const db = getAsyncDb();
  const now = new Date().toISOString();
  await db.run('UPDATE users SET full_name = ?, updated_at = ? WHERE id = ?', trimmed, now, userId);
  const updated = await db.get<{
    id: string;
    full_name: string;
    email: string;
    created_at: string;
    updated_at: string;
  }>('SELECT id, full_name, email, created_at, updated_at FROM users WHERE id = ?', userId);
  if (!updated) {
    throw new AuthError('Account not found.', 404);
  }
  return {
    id: updated.id,
    fullName: updated.full_name,
    email: updated.email,
    createdAt: updated.created_at,
    updatedAt: updated.updated_at,
  };
}

export async function deleteUserAccount(userId: string, password: string): Promise<void> {
  const db = getAsyncDb();
  const row = await db.get<{ password_hash: string }>(
    'SELECT password_hash FROM users WHERE id = ?',
    userId
  );
  if (!row) {
    throw new AuthError('Account not found.', 404);
  }
  const valid = await verifyPassword(password, row.password_hash);
  if (!valid) {
    throw new AuthError('Incorrect password. Account deletion cancelled.', 403);
  }

  // Delete authoritative DB records first (cascades sessions, profile, evidence, etc.)
  await db.run('DELETE FROM users WHERE id = ?', userId);

  // Then remove user's uploaded resume files from disk with path containment check
  const uploadsRoot = path.resolve(getUploadsDir());
  const userUploadDir = path.resolve(uploadsRoot, path.basename(userId));
  if (userUploadDir.startsWith(`${uploadsRoot}${path.sep}`) && fs.existsSync(userUploadDir)) {
    fs.rmSync(userUploadDir, { recursive: true, force: true });
  }
}
