import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Server } from 'node:http';
import { initDatabase, closeDb, getDb } from '../src/db/database.js';
import { createApp } from '../src/app.js';
import { hashSessionToken, createSession } from '../src/services/authService.js';
import { redactSecrets, getApiUsageSummary } from '../src/services/aiProviderService.js';
import { validateResumeFile } from '../src/services/fileValidation.js';
import { createRateLimiter } from '../src/middleware/rateLimit.js';
import express from 'express';

let server: Server;
let baseUrl: string;
let tempDir: string;

before(async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'careerly-p8-sec-'));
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

describe('Phase 8 — Security & Reliability Hardening', () => {
  it('sets defensive HTTP security headers and hides X-Powered-By', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-powered-by'), null);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('x-frame-options'), 'DENY');
    assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
    assert.equal(res.headers.get('cross-origin-opener-policy'), 'same-origin');
    assert.ok(res.headers.get('permissions-policy'));
  });

  it('returns clean 400 error on malformed JSON without leaking internals', async () => {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"email":"broken',
    });
    assert.equal(res.status, 400);
    const body = (await res.json()) as { error: string };
    assert.equal(body.error, 'Invalid JSON request body.');
  });

  it('rejects oversized auth inputs and SQL injection payloads safely', async () => {
    const hugePass = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Test User',
        email: 'hugepass@example.com',
        password: 'A'.repeat(200) + 'a1',
        confirmPassword: 'A'.repeat(200) + 'a1',
        termsAccepted: true,
      }),
    });
    assert.equal(hugePass.status, 400);

    const sqliLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: "' OR '1'='1' --",
        password: 'WrongPassword1',
      }),
    });
    assert.equal(sqliLogin.status, 401);

    const db = getDb();
    const userCount = db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number };
    assert.equal(userCount.c, 0);
  });

  it('verifies SQLite WAL, foreign_keys, and busy_timeout pragmas', () => {
    const db = getDb();
    const fk = db.prepare('PRAGMA foreign_keys;').get() as { foreign_keys: number };
    const jm = db.prepare('PRAGMA journal_mode;').get() as { journal_mode: string };
    const bt = db.prepare('PRAGMA busy_timeout;').get() as { timeout: number };
    assert.equal(fk.foreign_keys, 1);
    assert.equal(jm.journal_mode.toLowerCase(), 'wal');
    assert.ok(bt.timeout >= 5000);
  });

  it('invalidates Bearer token sessions on logout and blocks expired sessions', async () => {
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Session Test',
        email: 'sessiontest@example.com',
        password: 'StrongPassword1',
        confirmPassword: 'StrongPassword1',
        termsAccepted: true,
      }),
    });
    assert.equal(regRes.status, 201);
    const { user } = (await regRes.json()) as { user: { id: string } };

    // Create a Bearer session and verify logout revokes it server-side
    const session = await createSession(user.id, false);
    const meBefore = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${session.token}` },
    });
    assert.equal(meBefore.status, 200);

    const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${session.token}` },
    });
    assert.equal(logoutRes.status, 200);

    const meAfter = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${session.token}` },
    });
    assert.equal(meAfter.status, 401);

    // Expired session must be rejected and purged
    const expiredSession = await createSession(user.id, false);
    const db = getDb();
    db.prepare('UPDATE sessions SET expires_at = ? WHERE token_hash = ?').run(
      '2000-01-01T00:00:00.000Z',
      hashSessionToken(expiredSession.token)
    );
    const meExpired = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${expiredSession.token}` },
    });
    assert.equal(meExpired.status, 401);
  });

  it('validates ecosystem settings and portfolio payloads and scopes usage telemetry per user', async () => {
    const regA = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Telemetry A',
        email: 'telema@example.com',
        password: 'StrongPassword1',
        confirmPassword: 'StrongPassword1',
        termsAccepted: true,
      }),
    });
    const cookieA = extractCookie(regA);
    const userA = ((await regA.json()) as { user: { id: string } }).user;

    const regB = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Telemetry B',
        email: 'telemb@example.com',
        password: 'StrongPassword1',
        confirmPassword: 'StrongPassword1',
        termsAccepted: true,
      }),
    });
    const userB = ((await regB.json()) as { user: { id: string } }).user;

    const db = getDb();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO api_usage_logs (id, user_id, provider, model, feature, prompt_tokens, completion_tokens, total_tokens, latency_ms, success, error_code, created_at)
       VALUES (?, ?, 'gemini', 'test-model', 'secret_feature_b', 10, 10, 20, 100, 1, '', ?)`
    ).run('log-b-only', userB.id, now);

    const summaryA = await getApiUsageSummary(userA.id);
    assert.equal(summaryA.todayByFeature.length, 0);

    const summaryB = await getApiUsageSummary(userB.id);
    assert.equal(summaryB.todayByFeature.length, 1);

    // Invalid types rejected at API boundary
    const badPortfolio = await fetch(`${baseUrl}/api/ecosystem/portfolio`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({ isPublic: 'not-a-boolean' }),
    });
    assert.equal(badPortfolio.status, 400);

    const badSettings = await fetch(`${baseUrl}/api/ecosystem/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({ candidateDiscoveryConsent: 'yes' }),
    });
    assert.equal(badSettings.status, 400);
  });

  it('scrubs provider API key patterns in error messages and rejects null-byte filenames', () => {
    const leaked = 'Failed calling Gemini with key AIzaSyD1234567890abcdefghijklmnop and gsk_1234567890abcdefghijklmnop';
    const safe = redactSecrets(leaked);
    assert.ok(!safe.includes('AIzaSyD'));
    assert.ok(!safe.includes('gsk_1234'));
    assert.ok(safe.includes('[REDACTED]'));

    const nullByteFile = validateResumeFile('resume\0.pdf', Buffer.from('%PDF-1.4\nhello'));
    assert.equal(nullByteFile.valid, false);
  });

  it('enforces rate limiting with 429 and Retry-After header', async () => {
    const app = express();
    app.use(
      '/limited',
      createRateLimiter({ windowMs: 60_000, max: 2, message: 'Rate limited' }),
      (_req, res) => res.json({ ok: true })
    );
    const limServer = await new Promise<Server>((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });
    try {
      const addr = limServer.address();
      const url = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}/limited`;
      assert.equal((await fetch(url)).status, 200);
      assert.equal((await fetch(url)).status, 200);
      const blocked = await fetch(url);
      assert.equal(blocked.status, 429);
      assert.ok(blocked.headers.get('retry-after'));
    } finally {
      await new Promise<void>((resolve) => limServer.close(() => resolve()));
    }
  });
});
