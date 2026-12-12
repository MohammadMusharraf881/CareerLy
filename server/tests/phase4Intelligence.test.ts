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
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'careerly-p4-test-'));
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

describe('Phase 4 Career Intelligence, Analytics & Outcome Optimization', () => {
  let cookie = '';
  let job1Id = '';
  let job2Id = '';
  let roadmapId = '';

  it('tracks application funnel excluding withdrawn apps and records outcomes', async () => {
    const reg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Kavya Nair',
        email: 'kavya@example.com',
        password: 'Password123',
        confirmPassword: 'Password123',
        termsAccepted: true,
      }),
    });
    assert.equal(reg.status, 201);
    cookie = (reg.headers.get('set-cookie') || '').split(';')[0];

    await fetch(`${baseUrl}/api/profile`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        profile: {
          careerStage: 'entry_level',
          personalInfo: {
            fullName: 'Kavya Nair',
            email: 'kavya@example.com',
            phone: '+91 9876543210',
            location: 'Kochi, India',
            linkedinUrl: '',
            githubUrl: '',
            portfolioUrl: '',
          },
          professionalSummary: {
            summary: 'Aspiring Data Analyst with SQL and Python project experience.',
            careerObjective: '',
          },
          education: [
            {
              id: 'e1',
              institution: 'CUSAT',
              degree: 'B.Tech',
              specialization: 'IT',
              startYear: '2020',
              graduationYear: '2024',
              grade: '8.5',
            },
          ],
          workExperience: [],
          skills: {
            technical: ['Data Analysis'],
            languages: ['Python', 'SQL'],
            frameworks: [],
            databases: ['PostgreSQL'],
            analyticalTools: ['Excel'],
            soft: ['Communication'],
          },
          projects: [
            {
              id: 'p1',
              title: 'Churn Analysis Dashboard',
              description: 'Analyzed telecom churn using Python and SQL.',
              technologies: ['Python', 'SQL'],
              url: '',
              contributions: ['Built SQL cohort queries'],
            },
          ],
          certifications: [],
          achievements: [],
        },
      }),
    });

    // Create 2 target jobs
    const j1 = await fetch(`${baseUrl}/api/jobs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        title: 'Data Analyst',
        company: 'FinCorp',
        location: 'Bengaluru',
        description: 'Requires SQL, Python, Power BI, and Excel for analytics.',
      }),
    });
    job1Id = ((await j1.json()) as { job: { id: string } }).job.id;

    const j2 = await fetch(`${baseUrl}/api/jobs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        title: 'Junior Data Analyst',
        company: 'RetailTech',
        location: 'Remote',
        description: 'Requires SQL and Excel.',
      }),
    });
    job2Id = ((await j2.json()) as { job: { id: string } }).job.id;

    // Job 1 -> applied -> interview
    await fetch(`${baseUrl}/api/jobs/${job1Id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ status: 'applied' }),
    });
    await fetch(`${baseUrl}/api/intelligence/outcomes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        targetJobId: job1Id,
        outcome: 'interview',
        interviewFeedback: 'Asked deep SQL join questions',
        responseDays: 7,
      }),
    });

    // Job 2 -> withdrawn (must be excluded from submitted denominator)
    await fetch(`${baseUrl}/api/jobs/${job2Id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ status: 'withdrawn' }),
    });

    const analyticsRes = await fetch(`${baseUrl}/api/intelligence/analytics?period=30d`, {
      headers: { Cookie: cookie },
    });
    assert.equal(analyticsRes.status, 200);
    const analytics = (await analyticsRes.json()) as {
      overview: { applicationsSubmitted: number; interviewsAttended: number };
      funnel: { stages: { withdrawn: number }; smallSampleWarning: string | null };
      skillDemand: { recurringMissingSkills: Array<{ skill: string }> };
      outcomes: { avgResponseDays: number };
    };
    assert.equal(analytics.overview.applicationsSubmitted, 1);
    assert.equal(analytics.overview.interviewsAttended, 1);
    assert.equal(analytics.funnel.stages.withdrawn, 1);
    assert.ok(analytics.funnel.smallSampleWarning);
    assert.equal(analytics.outcomes.avgResponseDays, 7);
    assert.ok(analytics.skillDemand.recurringMissingSkills.some((s) => s.skill === 'Power BI'));
  });

  it('evaluates role readiness, manages next-best-actions, and evolves roadmaps', async () => {
    const readyRes = await fetch(`${baseUrl}/api/intelligence/readiness?role=Data%20Analyst`, {
      headers: { Cookie: cookie },
    });
    assert.equal(readyRes.status, 200);
    const readyBody = (await readyRes.json()) as {
      readiness: { classification: string; projectEvidenced: string[] };
    };
    assert.ok(readyBody.readiness.projectEvidenced.includes('Python'));
    assert.ok(readyBody.readiness.projectEvidenced.includes('SQL'));

    const actionsRes = await fetch(`${baseUrl}/api/intelligence/next-actions`, {
      headers: { Cookie: cookie },
    });
    const actionsBody = (await actionsRes.json()) as { actions: Array<{ key: string }> };
    assert.ok(actionsBody.actions.length >= 1);

    const firstKey = actionsBody.actions[0].key;
    const dismissRes = await fetch(
      `${baseUrl}/api/intelligence/next-actions/${encodeURIComponent(firstKey)}/state`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ status: 'completed' }),
      }
    );
    const afterDismiss = (await dismissRes.json()) as { actions: Array<{ key: string }> };
    assert.ok(!afterDismiss.actions.some((a) => a.key === firstKey));

    // Create roadmap, complete 1 task, then evolve to Data Scientist preserving completed task
    const rmRes = await fetch(`${baseUrl}/api/roadmaps`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ targetJobId: job1Id, hoursPerWeek: 8 }),
    });
    const rmBody = (await rmRes.json()) as {
      roadmap: { id: string; weeks: Array<{ tasks: Array<{ id: string }> }> };
    };
    roadmapId = rmBody.roadmap.id;
    const taskId = rmBody.roadmap.weeks[0].tasks[0].id;

    await fetch(`${baseUrl}/api/roadmaps/${roadmapId}/tasks/${taskId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ completed: true }),
    });

    const evolveRes = await fetch(`${baseUrl}/api/intelligence/roadmaps/${roadmapId}/evolve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ newTargetRole: 'Data Scientist' }),
    });
    assert.equal(evolveRes.status, 200);
    const evolved = (await evolveRes.json()) as {
      roadmap: { title: string; weeks: Array<{ tasks: Array<{ id: string; completed: boolean }> }> };
    };
    assert.ok(evolved.roadmap.title.includes('Data Scientist'));
    const preserved = evolved.roadmap.weeks.flatMap((w) => w.tasks).find((t) => t.id === taskId);
    assert.ok(preserved && preserved.completed === true);
  });

  it('creates career goals, generates growth report, and queries Assistant 2.0', async () => {
    const goalRes = await fetch(`${baseUrl}/api/intelligence/goals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        title: 'Transition to Data Science',
        targetRole: 'Data Scientist',
        milestones: ['Finish ML basics', 'Build 2 projects'],
      }),
    });
    assert.equal(goalRes.status, 201);

    const reportRes = await fetch(`${baseUrl}/api/intelligence/report?period=30d`, {
      headers: { Cookie: cookie },
    });
    assert.equal(reportRes.status, 200);
    const reportBody = (await reportRes.json()) as { markdown: string };
    assert.ok(reportBody.markdown.includes('Careerly Growth Report'));
    assert.ok(reportBody.markdown.includes('Kavya Nair'));

    const askRes = await fetch(`${baseUrl}/api/prep/assistant`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ prompt: 'What patterns can you identify in my applications?' }),
    });
    assert.equal(askRes.status, 201);
    const askBody = (await askRes.json()) as { messages: Array<{ role: string; content: string }> };
    const reply = askBody.messages.find((m) => m.role === 'assistant');
    assert.ok(reply && reply.content.includes('submitted application'));
  });
});
