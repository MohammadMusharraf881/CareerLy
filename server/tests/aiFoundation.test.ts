import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Server } from 'node:http';
import { initDatabase, closeDb } from '../src/db/database.js';
import { createApp } from '../src/app.js';

let server: Server;
let baseUrl: string;
let tempDir: string;

before(async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'careerly-ai-test-'));
  process.env.CAREERLY_DATA_DIR = tempDir;
  process.env.GEMINI_API_KEY = '';
  process.env.GROQ_API_KEY = '';
  process.env.YOUTUBE_API_KEY = '';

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

describe('API Foundation, Secret Protection & Graceful Fallbacks', () => {
  it('reports integration availability without exposing secret keys', async () => {
    process.env.GEMINI_API_KEY = 'secret-test-gemini-value-12345';
    const res = await fetch(`${baseUrl}/api/health/integrations`);
    assert.equal(res.status, 200);
    const text = await res.text();
    assert.ok(!text.includes('secret-test-gemini-value-12345'));
    const body = JSON.parse(text) as {
      ai: { configured: boolean; geminiConfigured: boolean };
    };
    assert.equal(body.ai.configured, true);
    assert.equal(body.ai.geminiConfigured, true);
    process.env.GEMINI_API_KEY = '';
  });

  it('falls back gracefully on dynamic assessments and YouTube search when keys are unset', async () => {
    const reg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Riya Patel',
        email: 'riya@example.com',
        password: 'Password123',
        confirmPassword: 'Password123',
        termsAccepted: true,
      }),
    });
    const cookie = (reg.headers.get('set-cookie') || '').split(';')[0];

    const assessRes = await fetch(
      `${baseUrl}/api/assessments/questions?category=sql_databases&difficulty=mixed`,
      { headers: { Cookie: cookie } }
    );
    assert.equal(assessRes.status, 200);
    const assessBody = (await assessRes.json()) as {
      source: string;
      questions: Array<unknown>;
      notice?: string;
    };
    assert.equal(assessBody.source, 'verified_bank');
    assert.ok(assessBody.questions.length >= 2);
    assert.ok(assessBody.notice?.includes('GEMINI_API_KEY'));

    const ytRes = await fetch(`${baseUrl}/api/ecosystem/learning-resources/youtube?topic=SQL`, {
      headers: { Cookie: cookie },
    });
    assert.equal(ytRes.status, 200);
    const ytBody = (await ytRes.json()) as { configured: boolean; notice?: string };
    assert.equal(ytBody.configured, false);
    assert.ok(ytBody.notice?.includes('YOUTUBE_API_KEY'));

    const usageRes = await fetch(`${baseUrl}/api/health/usage`, {
      headers: { Cookie: cookie },
    });
    assert.equal(usageRes.status, 200);
    const usageBody = (await usageRes.json()) as { todayCalls: number; dailyLimit: number };
    assert.equal(usageBody.todayCalls, 0);
    assert.ok(usageBody.dailyLimit >= 10);
  });
});
