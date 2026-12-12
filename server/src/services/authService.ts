import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getDb, getUploadsDir } from '../db/database.js';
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

  const db = getDb();
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email) as { id: string } | undefined;
  if (existing) {
    throw new AuthError('An account with this email already exists.', 409);
  }

  const userId = crypto.randomUUID();
  const now = new Date().toISOString();
  const passwordHash = await hashPassword(input.password);
  const initialProfile = createEmptyProfile(fullName, email);

  let session: { token: string; expiresAt: string };
  db.exec('BEGIN IMMEDIATE;');
  try {
    db.prepare(
      `INSERT INTO users (id, full_name, email, password_hash, terms_accepted_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(userId, fullName, email, passwordHash, now, now, now);

    db.prepare(
      `INSERT INTO career_profiles (user_id, career_stage, profile_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?)`
    ).run(userId, initialProfile.careerStage, JSON.stringify(initialProfile), now, now);

    session = createSession(userId, false);
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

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
  const db = getDb();

  const row = db
    .prepare('SELECT id, full_name, email, password_hash, created_at, updated_at FROM users WHERE email = ?')
    .get(email) as
    | {
        id: string;
        full_name: string;
        email: string;
        password_hash: string;
        created_at: string;
        updated_at: string;
      }
    | undefined;

  if (!row) {
    throw new AuthError('Invalid email or password.', 401);
  }

  const valid = await verifyPassword(input.password, row.password_hash);
  if (!valid) {
    throw new AuthError('Invalid email or password.', 401);
  }

  const rememberMe = Boolean(input.rememberMe);
  const session = createSession(row.id, rememberMe);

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

export function createSession(userId: string, rememberMe: boolean): { token: string; expiresAt: string } {
  const db = getDb();
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(token);
  const now = new Date();
  const ttlMs = rememberMe ? 30 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
  const expiresAt = new Date(now.getTime() + ttlMs).toISOString();

  db.prepare(
    `INSERT INTO sessions (id, user_id, token_hash, remember_me, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(crypto.randomUUID(), userId, tokenHash, rememberMe ? 1 : 0, expiresAt, now.toISOString());

  return { token, expiresAt };
}

export function getUserBySessionToken(token: string): User | null {
  if (!token) return null;
  const db = getDb();
  const tokenHash = hashSessionToken(token);

  const row = db
    .prepare(
      `SELECT s.id as session_id, s.expires_at, u.id, u.full_name, u.email, u.created_at, u.updated_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as
    | {
        session_id: string;
        expires_at: string;
        id: string;
        full_name: string;
        email: string;
        created_at: string;
        updated_at: string;
      }
    | undefined;

  if (!row) return null;

  if (new Date(row.expires_at).getTime() <= Date.now()) {
    db.prepare('DELETE FROM sessions WHERE id = ?').run(row.session_id);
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

export function deleteSessionByToken(token: string): void {
  if (!token) return;
  const db = getDb();
  const tokenHash = hashSessionToken(token);
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
}

export function updateAccountDetails(userId: string, fullName: string): User {
  const trimmed = fullName.trim();
  if (trimmed.length < 2) {
    throw new AuthError('Full name must be at least 2 characters.', 400);
  }
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare('UPDATE users SET full_name = ?, updated_at = ? WHERE id = ?').run(trimmed, now, userId);
  const updated = db
    .prepare('SELECT id, full_name, email, created_at, updated_at FROM users WHERE id = ?')
    .get(userId) as {
    id: string;
    full_name: string;
    email: string;
    created_at: string;
    updated_at: string;
  };
  return {
    id: updated.id,
    fullName: updated.full_name,
    email: updated.email,
    createdAt: updated.created_at,
    updatedAt: updated.updated_at,
  };
}

export async function deleteUserAccount(userId: string, password: string): Promise<void> {
  const db = getDb();
  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(userId) as
    | { password_hash: string }
    | undefined;
  if (!row) {
    throw new AuthError('Account not found.', 404);
  }
  const valid = await verifyPassword(password, row.password_hash);
  if (!valid) {
    throw new AuthError('Incorrect password. Account deletion cancelled.', 403);
  }

  // Delete authoritative DB records first (cascades sessions, profile, evidence, etc.)
  db.prepare('DELETE FROM users WHERE id = ?').run(userId);

  // Then remove user's uploaded resume files from disk with path containment check
  const uploadsRoot = path.resolve(getUploadsDir());
  const userUploadDir = path.resolve(uploadsRoot, path.basename(userId));
  if (userUploadDir.startsWith(`${uploadsRoot}${path.sep}`) && fs.existsSync(userUploadDir)) {
    fs.rmSync(userUploadDir, { recursive: true, force: true });
  }
}
