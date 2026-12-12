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
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'careerly-p2-test-'));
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

describe('Phase 2 End-to-End Preparation Workflow', () => {
  let cookie = '';
  let jobId = '';
  let versionId = '';
  let roadmapId = '';
  let questionId = '';
  let mockId = '';

  it('sets up user profile and target job with skill-gap analysis', async () => {
    const reg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Meera Iyer',
        email: 'meera@example.com',
        password: 'Password123',
        confirmPassword: 'Password123',
        termsAccepted: true,
      }),
    });
    assert.equal(reg.status, 201);
    cookie = (reg.headers.get('set-cookie') || '').split(';')[0];

    // Save a realistic career profile
    const profRes = await fetch(`${baseUrl}/api/profile`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        profile: {
          careerStage: 'entry_level',
          personalInfo: {
            fullName: 'Meera Iyer',
            email: 'meera@example.com',
            phone: '+91 9876543210',
            location: 'Chennai, India',
            linkedinUrl: '',
            githubUrl: '',
            portfolioUrl: '',
          },
          professionalSummary: { summary: '', careerObjective: '' },
          education: [
            {
              id: 'e1',
              institution: 'Anna University',
              degree: 'B.E.',
              specialization: 'Computer Science',
              startYear: '2020',
              graduationYear: '2024',
              grade: '8.7',
            },
          ],
          workExperience: [
            {
              id: 'w1',
              company: 'Analytics Startup',
              jobTitle: 'Data Intern',
              employmentType: 'Internship',
              startDate: 'Jan 2024',
              endDate: 'May 2024',
              isCurrent: false,
              responsibilities: ['Worked on SQL queries'],
              achievements: [],
            },
          ],
          skills: {
            technical: ['Data Analysis'],
            languages: ['Python', 'SQL'],
            frameworks: [],
            databases: ['PostgreSQL'],
            analyticalTools: [],
            soft: ['Communication'],
          },
          projects: [
            {
              id: 'p1',
              title: 'Sales Insights Engine',
              description: 'Analyzed retail sales trends using Python and SQL.',
              technologies: ['Python', 'SQL'],
              url: '',
              contributions: ['Built ETL cleaning script'],
            },
          ],
          certifications: [],
          achievements: [],
        },
      }),
    });
    assert.equal(profRes.status, 200);

    // Submit target Data Analyst JD
    const jobRes = await fetch(`${baseUrl}/api/jobs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        title: 'Data Analyst',
        company: 'FinSight India',
        location: 'Bengaluru',
        description:
          'Seeking a Data Analyst with strong SQL, Python, Excel, and Power BI skills. Responsibilities include building interactive dashboards and analyzing customer churn.',
      }),
    });
    assert.equal(jobRes.status, 201);
    const jobBody = (await jobRes.json()) as {
      job: { id: string; fitAnalysis: { matchedSkills: string[]; missingCriticalSkills: string[] } };
    };
    jobId = jobBody.job.id;
    assert.ok(jobBody.job.fitAnalysis.matchedSkills.includes('Python'));
    assert.ok(jobBody.job.fitAnalysis.matchedSkills.includes('SQL'));
    assert.ok(jobBody.job.fitAnalysis.missingCriticalSkills.includes('Excel'));
    assert.ok(jobBody.job.fitAnalysis.missingCriticalSkills.includes('Power BI'));
  });

  it('analyzes resume for target job, accepts suggestion without fabricating missing skills, and exports', async () => {
    const createRes = await fetch(`${baseUrl}/api/resume-improvement`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ targetJobId: jobId, versionName: 'Data Analyst Tailored' }),
    });
    assert.equal(createRes.status, 201);
    const created = (await createRes.json()) as {
      version: {
        id: string;
        suggestions: Array<{ id: string; section: string }>;
        updatedProfile: { skills: { analyticalTools: string[] } };
      };
    };
    versionId = created.version.id;
    assert.ok(created.version.suggestions.length >= 2);
    // Must NEVER fabricate Excel or Power BI into user's skills
    assert.equal(created.version.updatedProfile.skills.analyticalTools.length, 0);

    const summarySuggestion = created.version.suggestions.find((s) => s.section === 'summary');
    assert.ok(summarySuggestion);

    const acceptRes = await fetch(
      `${baseUrl}/api/resume-improvement/${versionId}/suggestions/${summarySuggestion.id}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ status: 'accepted' }),
      }
    );
    assert.equal(acceptRes.status, 200);

    const exportRes = await fetch(`${baseUrl}/api/resume-improvement/${versionId}/export`, {
      headers: { Cookie: cookie },
    });
    assert.equal(exportRes.status, 200);
    const expBody = (await exportRes.json()) as { markdown: string };
    assert.ok(expBody.markdown.includes('Meera Iyer'));
  });

  it('generates learning roadmap from skill gaps and tracks task completion', async () => {
    const rmRes = await fetch(`${baseUrl}/api/roadmaps`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ targetJobId: jobId, hoursPerWeek: 8 }),
    });
    assert.equal(rmRes.status, 201);
    const rmBody = (await rmRes.json()) as {
      roadmap: {
        id: string;
        weeks: Array<{ tasks: Array<{ id: string }> }>;
        progressPercentage: number;
      };
    };
    roadmapId = rmBody.roadmap.id;
    const firstTaskId = rmBody.roadmap.weeks[0].tasks[0].id;

    const toggleRes = await fetch(`${baseUrl}/api/roadmaps/${roadmapId}/tasks/${firstTaskId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ completed: true }),
    });
    assert.equal(toggleRes.status, 200);
    const toggled = (await toggleRes.json()) as { roadmap: { progressPercentage: number } };
    assert.ok(toggled.roadmap.progressPercentage > 0);
  });

  it('generates grounded interview questions, evaluates answers, and runs mock interview', async () => {
    const qRes = await fetch(`${baseUrl}/api/interviews/questions/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ targetJobId: jobId, category: 'project', difficulty: 'intermediate' }),
    });
    assert.equal(qRes.status, 201);
    const qBody = (await qRes.json()) as { questions: Array<{ id: string; question: string }> };
    questionId = qBody.questions[0].id;
    assert.ok(qBody.questions[0].question.includes('Sales Insights Engine'));

    const evalRes = await fetch(`${baseUrl}/api/interviews/questions/${questionId}/evaluate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        answer:
          'In my Sales Insights Engine project, I used Python and SQL to clean 50,000 retail records and identify seasonal churn patterns, which reduced manual reporting time by 40%.',
      }),
    });
    assert.equal(evalRes.status, 201);
    const evalBody = (await evalRes.json()) as { entry: { evaluation: { overallScore: number } } };
    assert.ok(evalBody.entry.evaluation.overallScore >= 60);

    // Start & finish mock interview
    const mockStart = await fetch(`${baseUrl}/api/interviews/mock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ targetJobId: jobId, categories: ['technical', 'behavioral'] }),
    });
    assert.equal(mockStart.status, 201);
    const mockBody = (await mockStart.json()) as { session: { id: string } };
    mockId = mockBody.session.id;

    const mockAns = await fetch(`${baseUrl}/api/interviews/mock/${mockId}/answer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        answer: 'I used SQL joins and Python pandas to clean and aggregate sales data.',
      }),
    });
    assert.equal(mockAns.status, 200);

    const mockFinish = await fetch(`${baseUrl}/api/interviews/mock/${mockId}/finish`, {
      method: 'POST',
      headers: { Cookie: cookie },
    });
    assert.equal(mockFinish.status, 200);
    const finished = (await mockFinish.json()) as { session: { status: string; summary: { averageScore: number } } };
    assert.equal(finished.session.status, 'completed');
    assert.ok(finished.session.summary.averageScore > 0);
  });

  it('submits an online assessment and queries Prep Dashboard & Assistant', async () => {
    const qsRes = await fetch(
      `${baseUrl}/api/assessments/questions?category=sql_databases&difficulty=mixed`,
      { headers: { Cookie: cookie } }
    );
    assert.equal(qsRes.status, 200);
    const qsBody = (await qsRes.json()) as { questions: Array<{ id: string; correctIndex: number }> };
    assert.ok(qsBody.questions.length >= 2);

    const submitRes = await fetch(`${baseUrl}/api/assessments/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        category: 'sql_databases',
        difficulty: 'mixed',
        questionIds: qsBody.questions.map((q) => q.id),
        answers: qsBody.questions.map((q) => q.correctIndex),
        timeTakenSeconds: 45,
      }),
    });
    assert.equal(submitRes.status, 201);
    const attemptBody = (await submitRes.json()) as { attempt: { accuracy: number } };
    assert.equal(attemptBody.attempt.accuracy, 100);

    const prepDash = await fetch(`${baseUrl}/api/prep/dashboard`, {
      headers: { Cookie: cookie },
    });
    assert.equal(prepDash.status, 200);
    const dashBody = (await prepDash.json()) as {
      targetJobsCount: number;
      readinessDistinction: { learningActivitiesCompleted: number; assessmentsPassedCount: number };
    };
    assert.equal(dashBody.targetJobsCount, 1);
    assert.equal(dashBody.readinessDistinction.learningActivitiesCompleted, 1);
    assert.equal(dashBody.readinessDistinction.assessmentsPassedCount, 1);

    const askRes = await fetch(`${baseUrl}/api/prep/assistant`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ prompt: 'Which skill gaps are still unresolved?' }),
    });
    assert.equal(askRes.status, 201);
    const askBody = (await askRes.json()) as { messages: Array<{ role: string; content: string }> };
    const reply = askBody.messages.find((m) => m.role === 'assistant');
    assert.ok(reply && reply.content.includes('Excel'));
  });
});
