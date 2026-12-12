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
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'careerly-p3-test-'));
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

describe('Phase 3 Intelligent Job Discovery & Opportunity Intelligence', () => {
  let cookie = '';
  let job1Id = '';
  let job2Id = '';

  it('imports, deduplicates, and detects expired/suspicious listings', async () => {
    const reg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Siddharth Rao',
        email: 'siddharth@example.com',
        password: 'Password123',
        confirmPassword: 'Password123',
        termsAccepted: true,
      }),
    });
    assert.equal(reg.status, 201);
    cookie = (reg.headers.get('set-cookie') || '').split(';')[0];

    // Set up profile with Python, SQL, React
    await fetch(`${baseUrl}/api/profile`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        profile: {
          careerStage: 'entry_level',
          personalInfo: {
            fullName: 'Siddharth Rao',
            email: 'siddharth@example.com',
            phone: '+91 9876543210',
            location: 'Bengaluru, India',
            linkedinUrl: '',
            githubUrl: '',
            portfolioUrl: '',
          },
          professionalSummary: {
            summary:
              'Backend and Data Engineer skilled in Python, SQL, PostgreSQL, and React web applications.',
            careerObjective: '',
          },
          education: [
            {
              id: 'e1',
              institution: 'IIIT Bangalore',
              degree: 'B.Tech',
              specialization: 'CS',
              startYear: '2020',
              graduationYear: '2024',
              grade: '8.6',
            },
          ],
          workExperience: [],
          skills: {
            technical: ['REST API'],
            languages: ['Python', 'SQL'],
            frameworks: ['React'],
            databases: ['PostgreSQL'],
            analyticalTools: [],
            soft: ['Communication'],
          },
          projects: [],
          certifications: [],
          achievements: [],
        },
      }),
    });

    // Import Job 1 (Strong match in Bengaluru)
    const imp1 = await fetch(`${baseUrl}/api/discovery/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        title: 'Junior Python & SQL Developer',
        company: 'FinTech Bengaluru',
        location: 'Bengaluru, Karnataka',
        sourceName: 'FinTech Careers',
        sourceUrl: 'https://example.com/careers',
        applyUrl: 'https://example.com/apply/1',
        workArrangement: 'hybrid',
        employmentType: 'full_time',
        experienceLevel: 'fresher',
        description:
          'Looking for a fresher with Python, SQL, and PostgreSQL skills to build reliable backend services.',
      }),
    });
    assert.equal(imp1.status, 201);
    const body1 = (await imp1.json()) as { job: { id: string; match: { classification: string } } };
    job1Id = body1.job.id;
    assert.equal(body1.job.match.classification, 'strong_match');

    // Duplicate import of Job 1 should not create a second row
    const impDup = await fetch(`${baseUrl}/api/discovery/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        title: 'Junior Python & SQL Developer',
        company: 'FinTech Bengaluru',
        location: 'Bengaluru, Karnataka',
        sourceName: 'FinTech Careers',
        sourceUrl: 'https://example.com/careers',
        applyUrl: 'https://example.com/apply/1',
        description:
          'Looking for a fresher with Python, SQL, and PostgreSQL skills to build reliable backend services.',
      }),
    });
    assert.equal(impDup.status, 201);
    const dupBody = (await impDup.json()) as { job: { id: string } };
    assert.equal(dupBody.job.id, job1Id);

    // Import Job 2 (Stretch / Prepare first with Kubernetes, AWS, Go)
    const imp2 = await fetch(`${baseUrl}/api/discovery/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        title: 'Cloud Infrastructure Engineer',
        company: 'CloudScale India',
        location: 'Remote, India',
        sourceName: 'CloudScale Careers',
        sourceUrl: 'https://cloudscale.example.com/jobs',
        applyUrl: 'https://cloudscale.example.com/apply/2',
        workArrangement: 'remote',
        employmentType: 'full_time',
        experienceLevel: '1-3',
        description:
          'Seeking engineer experienced in Go, Kubernetes, AWS, Terraform, and Docker.',
      }),
    });
    assert.equal(imp2.status, 201);
    const body2 = (await imp2.json()) as { job: { id: string; suspiciousFlags: string[] } };
    job2Id = body2.job.id;

    // Import Expired + Suspicious listing
    const impBad = await fetch(`${baseUrl}/api/discovery/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        title: 'Suspicious Data Entry',
        company: 'Shady Corp',
        location: 'Delhi',
        sourceName: 'Unknown Board',
        sourceUrl: 'http://shady.example.com',
        applyUrl: 'http://shady.example.com/apply',
        deadlineAt: '2020-01-01T00:00:00.000Z',
        description: 'Pay refundable registration fee and send Aadhaar card details to apply.',
      }),
    });
    assert.equal(impBad.status, 201);
    const badBody = (await impBad.json()) as {
      job: { freshnessStatus: string; isFlagged: boolean; suspiciousFlags: string[] };
    };
    assert.equal(badBody.job.freshnessStatus, 'expired');
    assert.equal(badBody.job.isFlagged, true);
    assert.ok(badBody.job.suspiciousFlags.length >= 2);
  });

  it('filters search, recommends jobs, compares jobs, and saves to tracker without duplicates', async () => {
    const searchRes = await fetch(
      `${baseUrl}/api/discovery/search?location=Bengaluru&workArrangement=hybrid`,
      { headers: { Cookie: cookie } }
    );
    assert.equal(searchRes.status, 200);
    const searchBody = (await searchRes.json()) as { jobs: Array<{ id: string }>; total: number };
    assert.equal(searchBody.total, 1);
    assert.equal(searchBody.jobs[0].id, job1Id);

    // Recommendations
    const recRes = await fetch(`${baseUrl}/api/discovery/recommendations`, {
      headers: { Cookie: cookie },
    });
    assert.equal(recRes.status, 200);
    const recBody = (await recRes.json()) as { strongMatches: Array<{ id: string }> };
    assert.ok(recBody.strongMatches.some((j) => j.id === job1Id));

    // Compare Job 1 & Job 2
    const cmpRes = await fetch(`${baseUrl}/api/discovery/compare`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ jobIds: [job1Id, job2Id] }),
    });
    assert.equal(cmpRes.status, 200);
    const cmpBody = (await cmpRes.json()) as { summary: { mostAlignedJobId: string } };
    assert.equal(cmpBody.summary.mostAlignedJobId, job1Id);

    // Save & Apply Job 1 -> should not duplicate in target_jobs
    await fetch(`${baseUrl}/api/discovery/jobs/${job1Id}/save`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ status: 'saved', notes: 'Good fresher fit' }),
    });
    await fetch(`${baseUrl}/api/discovery/jobs/${job1Id}/save`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ status: 'applied' }),
    });
    const savedJobsRes = await fetch(`${baseUrl}/api/jobs`, { headers: { Cookie: cookie } });
    const savedJobsBody = (await savedJobsRes.json()) as { jobs: Array<{ status: string }> };
    assert.equal(savedJobsBody.jobs.length, 1);
    assert.equal(savedJobsBody.jobs[0].status, 'applied');
  });

  it('creates smart job alerts without duplicate notifications and tracks real analytics', async () => {
    const alertRes = await fetch(`${baseUrl}/api/discovery/alerts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        name: 'Python Bengaluru Alert',
        criteria: { query: 'Python', locations: ['Bengaluru'] },
        frequency: 'daily',
      }),
    });
    assert.equal(alertRes.status, 201);

    const alertsList = await fetch(`${baseUrl}/api/discovery/alerts`, {
      headers: { Cookie: cookie },
    });
    const alertsBody = (await alertsList.json()) as {
      alerts: Array<{ id: string }>;
      notifications: Array<{ jobId: string }>;
    };
    assert.equal(alertsBody.alerts.length, 1);
    assert.equal(alertsBody.notifications.length, 1);
    assert.equal(alertsBody.notifications[0].jobId, job1Id);

    // View detail to log activity
    await fetch(`${baseUrl}/api/discovery/jobs/${job1Id}`, { headers: { Cookie: cookie } });

    const analyticsRes = await fetch(`${baseUrl}/api/discovery/analytics`, {
      headers: { Cookie: cookie },
    });
    assert.equal(analyticsRes.status, 200);
    const analytics = (await analyticsRes.json()) as {
      jobsDiscovered: number;
      jobsViewed: number;
      jobsSaved: number;
      jobsApplied: number;
    };
    assert.ok(analytics.jobsDiscovered >= 2);
    assert.ok(analytics.jobsViewed >= 1);
    assert.equal(analytics.jobsSaved, 1);
    assert.equal(analytics.jobsApplied, 1);
  });
});
