import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Server } from 'node:http';
import { initDatabase, closeDb, getDb } from '../src/db/database.js';
import { createApp } from '../src/app.js';

let server: Server;
let baseUrl: string;
let tempDir: string;

before(async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'careerly-auth-test-'));
  process.env.CAREERLY_DATA_DIR = tempDir;
  initDatabase(path.join(tempDir, 'test.db'));
  const app = createApp();
  await new Promise<void>((resolve) => {
    server = app.listen(0, () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        baseUrl = `http://127.0.0.1:${addr.port}`;
      }
      resolve();
    });
  });
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  closeDb();
  fs.rmSync(tempDir, { recursive: true, force: true });
});

function extractCookie(res: Response): string {
  const raw = res.headers.get('set-cookie') || '';
  return raw.split(';')[0] || '';
}

describe('Authentication & Security', () => {
  let userACookie = '';
  let userBCookie = '';

  it('rejects unauthenticated access to protected endpoints', async () => {
    const profileRes = await fetch(`${baseUrl}/api/profile`);
    assert.equal(profileRes.status, 401);

    const resumeRes = await fetch(`${baseUrl}/api/resume`);
    assert.equal(resumeRes.status, 401);

    const dashRes = await fetch(`${baseUrl}/api/dashboard`);
    assert.equal(dashRes.status, 401);
  });

  it('registers a new user and hashes password securely', async () => {
    const res = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Aarav Sharma',
        email: 'aarav@example.com',
        password: 'Password123',
        confirmPassword: 'Password123',
        termsAccepted: true,
      }),
    });
    assert.equal(res.status, 201);
    const body = (await res.json()) as { user: { email: string; fullName: string } };
    assert.equal(body.user.email, 'aarav@example.com');
    userACookie = extractCookie(res);
    assert.ok(userACookie.startsWith('careerly_session='));

    // Verify password is NOT stored in plain text
    const db = getDb();
    const row = db
      .prepare('SELECT password_hash FROM users WHERE email = ?')
      .get('aarav@example.com') as { password_hash: string };
    assert.ok(row.password_hash.includes(':'));
    assert.notEqual(row.password_hash, 'Password123');
    assert.ok(!row.password_hash.includes('Password123'));
  });

  it('prevents duplicate email registration', async () => {
    const res = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Aarav Duplicate',
        email: 'aarav@example.com',
        password: 'Password123',
        confirmPassword: 'Password123',
        termsAccepted: true,
      }),
    });
    assert.equal(res.status, 409);
  });

  it('rejects invalid login credentials', async () => {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'aarav@example.com',
        password: 'WrongPassword1',
      }),
    });
    assert.equal(res.status, 401);
  });

  it('logs out and invalidates session token', async () => {
    const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Cookie: userACookie },
    });
    assert.equal(logoutRes.status, 200);

    const meAfter = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: userACookie },
    });
    assert.equal(meAfter.status, 401);
  });

  it('isolates data between authenticated users', async () => {
    // Log User A back in
    const loginA = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'aarav@example.com',
        password: 'Password123',
        rememberMe: false,
      }),
    });
    userACookie = extractCookie(loginA);

    // Register User B
    const regB = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Priya Nair',
        email: 'priya@example.com',
        password: 'Password123',
        confirmPassword: 'Password123',
        termsAccepted: true,
      }),
    });
    userBCookie = extractCookie(regB);

    // User B fetches their profile -> must belong to Priya, not Aarav
    const profileB = await fetch(`${baseUrl}/api/profile`, {
      headers: { Cookie: userBCookie },
    });
    const bodyB = (await profileB.json()) as { profile: { personalInfo: { email: string } } };
    assert.equal(bodyB.profile.personalInfo.email, 'priya@example.com');

    // User A fetches their profile -> must belong to Aarav
    const profileA = await fetch(`${baseUrl}/api/profile`, {
      headers: { Cookie: userACookie },
    });
    const bodyA = (await profileA.json()) as { profile: { personalInfo: { email: string } } };
    assert.equal(bodyA.profile.personalInfo.email, 'aarav@example.com');
  });

  it('supports account deletion with password confirmation', async () => {
    const failDel = await fetch(`${baseUrl}/api/auth/account`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', Cookie: userBCookie },
      body: JSON.stringify({ password: 'WrongPassword' }),
    });
    assert.equal(failDel.status, 403);

    const okDel = await fetch(`${baseUrl}/api/auth/account`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', Cookie: userBCookie },
      body: JSON.stringify({ password: 'Password123' }),
    });
    assert.equal(okDel.status, 200);

    const checkMe = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: userBCookie },
    });
    assert.equal(checkMe.status, 401);
  });
});
