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

function buildMinimalPdf(text: string): Buffer {
  const escaped = text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const lines = escaped.split('\n');
  let streamContent = 'BT\n/F1 11 Tf\n50 750 Td\n14 TL\n';
  for (const line of lines) {
    streamContent += `(${line}) Tj T*\n`;
  }
  streamContent += 'ET';

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${Buffer.byteLength(streamContent, 'utf8')} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }
  const xrefOffset = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, 'utf8');
}

before(async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'careerly-p6-test-'));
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

describe('Phase 6 Unified Career Intelligence Integration', () => {
  let cookie = '';
  let userId = '';
  let jobId = '';
  let roadmapId = '';

  it('integrates profile, resume claims vs demonstrated evidence, and resume update invalidation', async () => {
    const reg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Rohan Deshmukh',
        email: 'rohan.p6@example.com',
        password: 'Password123',
        confirmPassword: 'Password123',
        termsAccepted: true,
      }),
    });
    assert.equal(reg.status, 201);
    cookie = (reg.headers.get('set-cookie') || '').split(';')[0];
    userId = ((await reg.json()) as { user: { id: string } }).user.id;

    // Upload initial PDF resume
    const pdf1 = buildMinimalPdf('Rohan Deshmukh\nrohan.p6@example.com\nSKILLS\nPython, SQL, Docker');
    const form1 = new FormData();
    form1.append('resume', new Blob([new Uint8Array(pdf1)], { type: 'application/pdf' }), 'rohan-v1.pdf');
    const up1 = await fetch(`${baseUrl}/api/resume/upload`, {
      method: 'POST',
      headers: { Cookie: cookie },
      body: form1,
    });
    assert.equal(up1.status, 201);

    // Save confirmed profile: claims Docker (unverified!), plus Python in project (demonstrated!)
    const profRes = await fetch(`${baseUrl}/api/profile`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        profile: {
          careerStage: 'entry_level',
          personalInfo: {
            fullName: 'Rohan Deshmukh',
            email: 'rohan.p6@example.com',
            phone: '+91 9822223344',
            location: 'Pune, India',
            linkedinUrl: '',
            githubUrl: '',
            portfolioUrl: '',
          },
          professionalSummary: {
            summary: 'Entry-level developer experienced with Python data scripts.',
            careerObjective: '',
          },
          education: [
            {
              id: 'edu1',
              institution: 'COEP Pune',
              degree: 'B.Tech',
              specialization: 'IT',
              startYear: '2021',
              graduationYear: '2025',
              grade: '8.4',
            },
          ],
          workExperience: [],
          skills: {
            technical: ['Docker'],
            languages: ['Python', 'SQL'],
            frameworks: [],
            databases: [],
            analyticalTools: [],
            soft: [],
          },
          projects: [
            {
              id: 'proj1',
              title: 'Log Analyzer',
              description: 'Parsed server logs with Python.',
              technologies: ['Python'],
              url: '',
              contributions: ['Built CLI aggregator'],
            },
          ],
          certifications: [],
          achievements: [],
        },
      }),
    });
    assert.equal(profRes.status, 200);

    const snap1Res = await fetch(`${baseUrl}/api/intelligence/snapshot`, {
      headers: { Cookie: cookie },
    });
    assert.equal(snap1Res.status, 200);
    const snap1 = (await snap1Res.json()) as {
      snapshot: {
        version: number;
        profileSummary: { resumeFilename: string };
        resumeIntelligence: { unverifiedClaimedSkills: string[]; demonstratedSkillsCount: number };
      };
    };
    assert.equal(snap1.snapshot.profileSummary.resumeFilename, 'rohan-v1.pdf');
    assert.ok(snap1.snapshot.resumeIntelligence.unverifiedClaimedSkills.includes('Docker'));

    // Replace resume -> invalidates snapshot & updates active filename after lazy rebuild
    const pdf2 = buildMinimalPdf('Rohan Deshmukh\nrohan.p6@example.com\nSKILLS\nPython, SQL, Kubernetes');
    const form2 = new FormData();
    form2.append('resume', new Blob([new Uint8Array(pdf2)], { type: 'application/pdf' }), 'rohan-v2.pdf');
    const up2 = await fetch(`${baseUrl}/api/resume/upload`, {
      method: 'POST',
      headers: { Cookie: cookie },
      body: form2,
    });
    assert.equal(up2.status, 201);

    const staleCheck = getDb()
      .prepare('SELECT is_stale, stale_reason FROM career_snapshots WHERE user_id = ?')
      .get(userId) as { is_stale: number; stale_reason: string };
    assert.equal(staleCheck.is_stale, 1);
    assert.equal(staleCheck.stale_reason, 'resume_uploaded');

    const snap2Res = await fetch(`${baseUrl}/api/intelligence/snapshot`, {
      headers: { Cookie: cookie },
    });
    const snap2 = (await snap2Res.json()) as {
      snapshot: { version: number; profileSummary: { resumeFilename: string } };
    };
    assert.equal(snap2.snapshot.profileSummary.resumeFilename, 'rohan-v2.pdf');
    assert.ok(snap2.snapshot.version > snap1.snapshot.version);
  });

  it('tracks repeated & failing assessments without inflating proficiency and feeds weak topics into roadmaps', async () => {
    // Attempt 1: Weak SQL assessment (0% -> wrong answers)
    const qsRes = await fetch(
      `${baseUrl}/api/assessments/questions?category=sql_databases&difficulty=mixed`,
      { headers: { Cookie: cookie } }
    );
    const qsBody = (await qsRes.json()) as {
      questions: Array<{ id: string; topic: string; correctIndex: number }>;
    };
    const wrongAnswers = qsBody.questions.map((q) => (q.correctIndex + 1) % 4);

    const subWeak = await fetch(`${baseUrl}/api/assessments/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        category: 'sql_databases',
        difficulty: 'mixed',
        questionIds: qsBody.questions.map((q) => q.id),
        answers: wrongAnswers,
        timeTakenSeconds: 40,
      }),
    });
    assert.equal(subWeak.status, 201);

    // Check snapshot -> SQL weak topics recorded & needsReview=true (never verified!)
    const snapWeakRes = await fetch(`${baseUrl}/api/intelligence/snapshot`, {
      headers: { Cookie: cookie },
    });
    const snapWeak = (await snapWeakRes.json()) as {
      snapshot: {
        assessmentSignals: {
          totalAttempts: number;
          avgAccuracy: number;
          weakTopics: Array<{ topic: string; latestAccuracy: number }>;
        };
        skillsOverview: Array<{ normalizedSkill: string; needsReview: boolean; assessed: boolean }>;
      };
    };
    assert.equal(snapWeak.snapshot.assessmentSignals.totalAttempts, 1);
    assert.equal(snapWeak.snapshot.assessmentSignals.avgAccuracy, 0);
    assert.ok(snapWeak.snapshot.assessmentSignals.weakTopics.length >= 1);
    const sqlOverview = snapWeak.snapshot.skillsOverview.find((s) => s.normalizedSkill === 'sql');
    assert.ok(sqlOverview);
    assert.equal(sqlOverview.assessed, true);
    assert.equal(sqlOverview.needsReview, true);

    // Create Target Job missing Power BI & Excel -> generate roadmap; weak SQL topic must be merged cleanly!
    const jobRes = await fetch(`${baseUrl}/api/jobs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        title: 'Data Analyst',
        company: 'FinMetric',
        location: 'Pune',
        description: 'Looking for a Data Analyst skilled in SQL, Python, Power BI, and Excel.',
      }),
    });
    assert.equal(jobRes.status, 201);
    jobId = ((await jobRes.json()) as { job: { id: string } }).job.id;

    const rmRes = await fetch(`${baseUrl}/api/roadmaps`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ targetJobId: jobId, hoursPerWeek: 8 }),
    });
    assert.equal(rmRes.status, 201);
    const rmBody = (await rmRes.json()) as {
      roadmap: {
        id: string;
        skillGaps: Array<{ skill: string; currentProficiency: string; demonstratedInAssessments: boolean }>;
        weeks: Array<{ tasks: Array<{ id: string; skill: string }> }>;
      };
    };
    roadmapId = rmBody.roadmap.id;

    // Must include Power BI, Excel AND missed assessment topic without duplicate gaps
    const gapSkillsLower = rmBody.roadmap.skillGaps.map((g) => g.skill.toLowerCase());
    assert.ok(gapSkillsLower.includes('power bi'));
    assert.ok(gapSkillsLower.includes('excel'));
    assert.ok(rmBody.roadmap.skillGaps.length >= 3);

    // Complete 1 learning task -> Power BI status becomes 'started' / learningCompleted, NEVER assessed
    const powerBiTask = rmBody.roadmap.weeks
      .flatMap((w) => w.tasks)
      .find((t) => t.skill.toLowerCase() === 'power bi')!;
    await fetch(`${baseUrl}/api/roadmaps/${roadmapId}/tasks/${powerBiTask.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ completed: true }),
    });

    const snapAfterTaskRes = await fetch(`${baseUrl}/api/intelligence/snapshot`, {
      headers: { Cookie: cookie },
    });
    const snapAfterTask = (await snapAfterTaskRes.json()) as {
      snapshot: {
        learningSignals: {
          skillsStatus: Array<{ skill: string; status: string }>;
        };
        skillsOverview: Array<{ normalizedSkill: string; assessed: boolean; learningCompleted: boolean }>;
      };
    };
    const pbiLearning = snapAfterTask.snapshot.learningSignals.skillsStatus.find(
      (s) => s.skill.toLowerCase() === 'power bi'
    );
    assert.ok(pbiLearning && (pbiLearning.status === 'started' || pbiLearning.status === 'completed'));
    const pbiOverview = snapAfterTask.snapshot.skillsOverview.find(
      (s) => s.normalizedSkill === 'power bi'
    );
    assert.ok(pbiOverview && pbiOverview.learningCompleted === true && pbiOverview.assessed === false);

    // Attempt 2: Retake SQL assessment with 100% -> repeated attempts reflected accurately
    const subPass = await fetch(`${baseUrl}/api/assessments/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        category: 'sql_databases',
        difficulty: 'mixed',
        questionIds: qsBody.questions.map((q) => q.id),
        answers: qsBody.questions.map((q) => q.correctIndex),
        timeTakenSeconds: 25,
      }),
    });
    assert.equal(subPass.status, 201);

    const snapPassRes = await fetch(`${baseUrl}/api/intelligence/snapshot`, {
      headers: { Cookie: cookie },
    });
    const snapPass = (await snapPassRes.json()) as {
      snapshot: {
        assessmentSignals: { totalAttempts: number; avgAccuracy: number };
      };
    };
    assert.equal(snapPass.snapshot.assessmentSignals.totalAttempts, 2);
    assert.equal(snapPass.snapshot.assessmentSignals.avgAccuracy, 50);
  });

  it('integrates mock interview dimensions & avoids double counting, and aligns dashboards, outcomes, and assistant', async () => {
    // Run and complete a mock interview referencing SQL & Python
    const mockStart = await fetch(`${baseUrl}/api/interviews/mock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ targetJobId: jobId, categories: ['technical', 'behavioral'] }),
    });
    assert.equal(mockStart.status, 201);
    const mockId = ((await mockStart.json()) as { session: { id: string } }).session.id;

    await fetch(`${baseUrl}/api/interviews/mock/${mockId}/answer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        answer:
          'In my Log Analyzer project with Python and SQL, I structured ETL checks to catch anomalies and cut parse failures by 35%.',
      }),
    });
    await fetch(`${baseUrl}/api/interviews/mock/${mockId}/finish`, {
      method: 'POST',
      headers: { Cookie: cookie },
    });

    // Mark job rejected + record outcome -> feedback must show up in outcomeSignals & next actions without inferring missing skill guilt
    await fetch(`${baseUrl}/api/intelligence/outcomes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        targetJobId: jobId,
        outcome: 'rejected',
        rejectionReason: 'Hiring freeze for role',
      }),
    });

    // Verify all 4 intelligence consumers report consistent unified state
    const [snapRes, dashRes, prepRes, actionsRes, skillsRes] = await Promise.all([
      fetch(`${baseUrl}/api/intelligence/snapshot`, { headers: { Cookie: cookie } }),
      fetch(`${baseUrl}/api/dashboard`, { headers: { Cookie: cookie } }),
      fetch(`${baseUrl}/api/prep/dashboard`, { headers: { Cookie: cookie } }),
      fetch(`${baseUrl}/api/intelligence/next-actions`, { headers: { Cookie: cookie } }),
      fetch(`${baseUrl}/api/intelligence/skills`, { headers: { Cookie: cookie } }),
    ]);

    const { snapshot } = (await snapRes.json()) as { snapshot: any };
    const dash = (await dashRes.json()) as any;
    const prep = (await prepRes.json()) as any;
    const { actions } = (await actionsRes.json()) as { actions: any[] };
    const skillsBody = (await skillsRes.json()) as { evidence: Array<{ sourceModule: string; sourceRecordId: string }> };

    // Mock interview dimensions computed and not double-counted
    assert.equal(snapshot.interviewSignals.completedMockCount, 1);
    assert.ok(typeof snapshot.interviewSignals.technicalKnowledgeAvg === 'number');
    assert.ok(typeof snapshot.interviewSignals.communicationAvg === 'number');
    assert.ok(typeof snapshot.interviewSignals.problemSolvingAvg === 'number');

    const mockEvidence = skillsBody.evidence.filter((e) => e.sourceModule === 'mock_interviews');
    const mockKeys = mockEvidence.map((e) => `${e.sourceRecordId}`);
    assert.ok(mockEvidence.length >= 1);
    assert.equal(
      new Set(skillsBody.evidence.map((e: any) => `${e.normalizedSkill}:${e.evidenceType}:${e.sourceRecordId}`)).size,
      skillsBody.evidence.length
    );
    assert.ok(mockKeys.every((k) => k === mockId));

    // Outcome adjusted insights & guardrail
    assert.equal(snapshot.outcomeSignals.rejectedCount, 1);
    assert.ok(snapshot.outcomeSignals.outcomeAdjustedInsights.length >= 1);
    assert.ok(snapshot.outcomeSignals.guardrailNote.includes('never treated as proof'));

    // Exact consistency across Dashboard, Prep Dashboard, Snapshot & Next-Actions API!
    assert.equal(dash.intelligenceSummary.version, snapshot.version);
    assert.equal(prep.snapshotMeta.version, snapshot.version);
    assert.deepEqual(dash.intelligenceSummary.recommendedNextActions, snapshot.recommendedNextActions);
    assert.deepEqual(actions, snapshot.recommendedNextActions);
    assert.equal(prep.primaryNextAction.key, actions[0].key);

    // Career Assistant uses the aligned snapshot state
    const askRes = await fetch(`${baseUrl}/api/prep/assistant`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ prompt: 'What should I focus on this week?' }),
    });
    assert.equal(askRes.status, 201);
    const askBody = (await askRes.json()) as { messages: Array<{ role: string; content: string }> };
    const reply = askBody.messages.find((m) => m.role === 'assistant');
    assert.ok(reply && reply.content.length > 20);
  });
});
