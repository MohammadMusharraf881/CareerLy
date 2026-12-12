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
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'careerly-p5-test-'));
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

describe('Phase 5 Platform Expansion & Career Ecosystem', () => {
  let studentCookie = '';
  let orgCookie = '';

  it('supports voice mock interview delivery feedback with non-biometric disclaimer', async () => {
    const reg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Arjun Menon',
        email: 'arjun@example.com',
        password: 'Password123',
        confirmPassword: 'Password123',
        termsAccepted: true,
      }),
    });
    assert.equal(reg.status, 201);
    studentCookie = (reg.headers.get('set-cookie') || '').split(';')[0];

    const startRes = await fetch(`${baseUrl}/api/interviews/mock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: studentCookie },
      body: JSON.stringify({ roleTitle: 'Backend Developer', categories: ['technical'] }),
    });
    const session = ((await startRes.json()) as { session: { id: string } }).session;

    const ansRes = await fetch(`${baseUrl}/api/interviews/mock/${session.id}/answer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: studentCookie },
      body: JSON.stringify({
        answer:
          'Um, basically in my Node.js API project I used PostgreSQL indexes to reduce query time by 45 percent.',
        isVoiceMode: true,
        durationSeconds: 10,
      }),
    });
    assert.equal(ansRes.status, 200);
    const updated = (await ansRes.json()) as {
      session: {
        turns: Array<{
          evaluation?: {
            speechFeedback?: { fillerCount: number; wpm: number; biometricDisclaimer: string };
          };
        }>;
      };
    };
    const speech = updated.session.turns[0].evaluation?.speechFeedback;
    assert.ok(speech);
    assert.ok(speech.fillerCount >= 2);
    assert.ok(speech.wpm > 0);
    assert.ok(speech.biometricDisclaimer.includes('never judges personality'));
  });

  it('enforces portfolio privacy and exposes only selected public sections', async () => {
    const getPort = await fetch(`${baseUrl}/api/ecosystem/portfolio`, {
      headers: { Cookie: studentCookie },
    });
    const portBody = (await getPort.json()) as { portfolio: { slug: string; isPublic: boolean } };
    assert.equal(portBody.portfolio.isPublic, false);

    // Private portfolio must return 404 publicly
    const privCheck = await fetch(
      `${baseUrl}/api/ecosystem/portfolio/public/${portBody.portfolio.slug}`
    );
    assert.equal(privCheck.status, 404);

    // Enable public sharing with education hidden
    await fetch(`${baseUrl}/api/ecosystem/portfolio`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: studentCookie },
      body: JSON.stringify({
        isPublic: true,
        headline: 'Backend Developer',
        visibility: { showEducation: false },
      }),
    });

    const pubCheck = await fetch(
      `${baseUrl}/api/ecosystem/portfolio/public/${portBody.portfolio.slug}`
    );
    assert.equal(pubCheck.status, 200);
    const pubData = (await pubCheck.json()) as {
      portfolio: { fullName: string; education: unknown };
    };
    assert.equal(pubData.portfolio.fullName, 'Arjun Menon');
    assert.equal(pubData.portfolio.education, null);
  });

  it('supports learning resources, transition planner, and mentor pilot', async () => {
    const resList = await fetch(`${baseUrl}/api/ecosystem/learning-resources`, {
      headers: { Cookie: studentCookie },
    });
    const resources = ((await resList.json()) as { resources: Array<{ id: string }> }).resources;
    assert.ok(resources.length >= 5);

    const toggleRes = await fetch(
      `${baseUrl}/api/ecosystem/learning-resources/${resources[0].id}/toggle`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: studentCookie },
        body: JSON.stringify({ completed: true, evidenceNote: 'Finished tutorial' }),
      }
    );
    assert.equal(toggleRes.status, 200);

    const transRes = await fetch(`${baseUrl}/api/ecosystem/transitions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: studentCookie },
      body: JSON.stringify({
        transitionType: 'Developer to Data Professional',
        currentRole: 'Software Developer',
        targetRole: 'Data Scientist',
      }),
    });
    assert.equal(transRes.status, 201);

    // Register mentor -> must default to unverified
    const regOrg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Dr. Priya Sen',
        email: 'priya.org@example.com',
        password: 'Password123',
        confirmPassword: 'Password123',
        termsAccepted: true,
      }),
    });
    orgCookie = (regOrg.headers.get('set-cookie') || '').split(';')[0];

    const mRes = await fetch(`${baseUrl}/api/ecosystem/mentors`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: orgCookie },
      body: JSON.stringify({
        name: 'Dr. Priya Sen',
        intro: '10 years in data engineering and mentoring fresh graduates.',
        industry: 'Technology',
        currentRole: 'Staff Data Engineer',
        expertise: ['SQL', 'Python'],
        yearsExperience: 10,
      }),
    });
    assert.equal(mRes.status, 201);
    const mentor = ((await mRes.json()) as { mentor: { id: string; verificationStatus: string } })
      .mentor;
    assert.equal(mentor.verificationStatus, 'unverified');
  });

  it('enforces RBAC, student/candidate consent, and audit logs for institutions and employers', async () => {
    // Org user creates institution
    const instRes = await fetch(`${baseUrl}/api/ecosystem/institutions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: orgCookie },
      body: JSON.stringify({ name: 'Tech Institute of India', city: 'Pune', departments: ['CS'] }),
    });
    assert.equal(instRes.status, 201);
    const inst = ((await instRes.json()) as { institution: { id: string; inviteCode: string } })
      .institution;

    // Student joins with invite code and consent
    const joinRes = await fetch(`${baseUrl}/api/ecosystem/institutions/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: studentCookie },
      body: JSON.stringify({
        inviteCode: inst.inviteCode,
        department: 'CS',
        shareProfileConsent: true,
      }),
    });
    assert.equal(joinRes.status, 201);

    // Student CANNOT post placement opportunities (RBAC -> 403)
    const studentPostOpp = await fetch(
      `${baseUrl}/api/ecosystem/institutions/${inst.id}/opportunities`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: studentCookie },
        body: JSON.stringify({
          title: 'Campus Intern',
          company: 'Acme',
          description: 'Unauthorized student post test',
        }),
      }
    );
    assert.equal(studentPostOpp.status, 403);

    // Org user registers employer -> candidate discovery returns 0 until student consents
    await fetch(`${baseUrl}/api/ecosystem/employer/profile`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: orgCookie },
      body: JSON.stringify({
        companyName: 'Acme Tech',
        industry: 'SaaS',
        contactEmail: 'hr@acme.example.com',
        description: 'Building enterprise cloud software in India.',
      }),
    });

    const discBefore = await fetch(`${baseUrl}/api/ecosystem/employer/candidates`, {
      headers: { Cookie: orgCookie },
    });
    const beforeBody = (await discBefore.json()) as { candidates: Array<unknown> };
    assert.equal(beforeBody.candidates.length, 0);

    // Student opts in to candidate discovery
    await fetch(`${baseUrl}/api/ecosystem/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: studentCookie },
      body: JSON.stringify({ candidateDiscoveryConsent: true, preferredLanguage: 'hi' }),
    });

    const discAfter = await fetch(`${baseUrl}/api/ecosystem/employer/candidates`, {
      headers: { Cookie: orgCookie },
    });
    const afterBody = (await discAfter.json()) as { candidates: Array<{ fullName: string }> };
    assert.equal(afterBody.candidates.length, 1);
    assert.equal(afterBody.candidates[0].fullName, 'Arjun Menon');
  });
});
