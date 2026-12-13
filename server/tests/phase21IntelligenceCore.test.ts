import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Server } from 'node:http';
import { initDatabase, closeDb, getDb } from '../src/db/database.js';
import { createApp } from '../src/app.js';
import { syncUserSkillEvidence } from '../src/services/skillEvidenceService.js';
import {
  getCareerSnapshot,
  invalidateCareerSnapshot,
  refreshCareerSnapshot,
} from '../src/services/careerSnapshotService.js';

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
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'careerly-p21-test-'));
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

describe('Phase 2.1 Intelligence Foundation (Snapshot & Skill Evidence Core)', () => {
  let cookieA = '';
  let cookieB = '';
  let userAId = '';
  let userBId = '';
  let roadmapId = '';
  let discoveredJobId = '';

  it('constructs snapshot from profile + resume data and preserves claimed/project/assessed/learning distinctions', async () => {
    const regA = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Ananya Verma',
        email: 'ananya.p21@example.com',
        password: 'Password123',
        confirmPassword: 'Password123',
        termsAccepted: true,
      }),
    });
    assert.equal(regA.status, 201);
    cookieA = (regA.headers.get('set-cookie') || '').split(';')[0];
    const regABody = (await regA.json()) as { user: { id: string } };
    userAId = regABody.user.id;

    // Upload a PDF resume containing Python, SQL, and Docker
    const pdfBuf = buildMinimalPdf(
      [
        'Ananya Verma',
        'ananya.p21@example.com | +91 9811112233 | Bengaluru, India',
        'SKILLS',
        'Python, SQL, Docker',
        'PROJECTS',
        'Order Streamer - Built streaming ETL using Python and SQL',
      ].join('\n')
    );
    const form = new FormData();
    form.append('resume', new Blob([new Uint8Array(pdfBuf)], { type: 'application/pdf' }), 'ananya.pdf');
    const upRes = await fetch(`${baseUrl}/api/resume/upload`, {
      method: 'POST',
      headers: { Cookie: cookieA },
      body: form,
    });
    assert.equal(upRes.status, 201);

    // Save confirmed profile with Python & SQL in skills, plus project using Python & PostgreSQL
    const profRes = await fetch(`${baseUrl}/api/profile`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({
        profile: {
          careerStage: 'entry_level',
          personalInfo: {
            fullName: 'Ananya Verma',
            email: 'ananya.p21@example.com',
            phone: '+91 9811112233',
            location: 'Bengaluru, India',
            linkedinUrl: '',
            githubUrl: '',
            portfolioUrl: '',
          },
          professionalSummary: {
            summary: 'Software and data graduate building backend and analytics pipelines.',
            careerObjective: '',
          },
          education: [
            {
              id: 'edu1',
              institution: 'NITK Surathkal',
              degree: 'B.Tech',
              specialization: 'CSE',
              startYear: '2021',
              graduationYear: '2025',
              grade: '8.9',
            },
          ],
          workExperience: [],
          skills: {
            technical: ['REST API'],
            languages: ['Python', 'SQL'],
            frameworks: [],
            databases: ['PostgreSQL'],
            analyticalTools: [],
            soft: ['Communication'],
          },
          projects: [
            {
              id: 'proj1',
              title: 'Retail Pipeline',
              description: 'Processed transactions with Python and PostgreSQL.',
              technologies: ['Python', 'PostgreSQL'],
              url: '',
              contributions: ['Designed warehouse tables'],
            },
          ],
          certifications: [],
          achievements: [],
        },
      }),
    });
    assert.equal(profRes.status, 200);

    // Complete a SQL assessment at 100%
    const qsRes = await fetch(
      `${baseUrl}/api/assessments/questions?category=sql_databases&difficulty=mixed`,
      { headers: { Cookie: cookieA } }
    );
    const qsBody = (await qsRes.json()) as {
      questions: Array<{ id: string; correctIndex: number }>;
    };
    const subRes = await fetch(`${baseUrl}/api/assessments/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({
        category: 'sql_databases',
        difficulty: 'mixed',
        questionIds: qsBody.questions.map((q) => q.id),
        answers: qsBody.questions.map((q) => q.correctIndex),
        timeTakenSeconds: 30,
      }),
    });
    assert.equal(subRes.status, 201);

    // Create a custom roadmap for Kubernetes & complete 1 task -> learning_completed ONLY (NOT assessed/project)
    const rmRes = await fetch(`${baseUrl}/api/roadmaps`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({ customSkills: ['Kubernetes'], hoursPerWeek: 8 }),
    });
    assert.equal(rmRes.status, 201);
    const rmBody = (await rmRes.json()) as {
      roadmap: { id: string; weeks: Array<{ tasks: Array<{ id: string; skill: string }> }> };
    };
    roadmapId = rmBody.roadmap.id;
    const k8sTask = rmBody.roadmap.weeks.flatMap((w) => w.tasks).find((t) => t.skill === 'Kubernetes')!;
    const toggleRes = await fetch(`${baseUrl}/api/roadmaps/${roadmapId}/tasks/${k8sTask.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({ completed: true }),
    });
    assert.equal(toggleRes.status, 200);

    // Complete official Power BI learning resource
    await fetch(`${baseUrl}/api/ecosystem/learning-resources/res-powerbi-learn/toggle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({ completed: true }),
    });

    // Fetch snapshot via API
    const snapRes = await fetch(`${baseUrl}/api/intelligence/snapshot`, {
      headers: { Cookie: cookieA },
    });
    assert.equal(snapRes.status, 200);
    const { snapshot } = (await snapRes.json()) as {
      snapshot: Awaited<ReturnType<typeof getCareerSnapshot>>;
    };

    assert.equal(snapshot.userId, userAId);
    assert.equal(snapshot.freshnessStatus, 'fresh');
    assert.ok(snapshot.version >= 1);
    assert.equal(snapshot.profileSummary.hasActiveResume, true);
    assert.equal(snapshot.profileSummary.resumeFilename, 'ananya.pdf');

    // Verify provenance distinctions
    const bySkill = new Map(snapshot.skillsOverview.map((s) => [s.normalizedSkill, s]));
    const sql = bySkill.get('sql');
    assert.ok(sql);
    assert.equal(sql.claimed, true);
    assert.equal(sql.assessed, true);
    assert.equal(sql.latestAssessmentAccuracy, 100);
    assert.equal(sql.highestClassification, 'assessed');

    const python = bySkill.get('python');
    assert.ok(python);
    assert.equal(python.claimed, true);
    assert.equal(python.projectEvidenced, true);
    assert.equal(python.assessed, false);

    // Kubernetes & Power BI: learningCompleted must NOT promote to assessed or projectEvidenced!
    const k8s = bySkill.get('kubernetes');
    assert.ok(k8s);
    assert.equal(k8s.learningCompleted, true);
    assert.equal(k8s.claimed, false);
    assert.equal(k8s.projectEvidenced, false);
    assert.equal(k8s.assessed, false);
    assert.equal(k8s.highestClassification, 'learning_only');

    const powerbi = bySkill.get('power bi');
    assert.ok(powerbi);
    assert.equal(powerbi.learningCompleted, true);
    assert.equal(powerbi.assessed, false);
    assert.equal(powerbi.highestClassification, 'learning_only');

    // REST API is claimed only
    const restApi = bySkill.get('rest api');
    assert.ok(restApi);
    assert.equal(restApi.claimed, true);
    assert.equal(restApi.projectEvidenced, false);
    assert.equal(restApi.assessed, false);
    assert.equal(restApi.highestClassification, 'claimed_only');
  });

  it('keeps skill evidence synchronization idempotent across repeated rebuilds', async () => {
    const first = await syncUserSkillEvidence(userAId);
    const second = await syncUserSkillEvidence(userAId);
    assert.equal(first.length, second.length);

    const firstKeys = first.map(
      (r) => `${r.normalizedSkill}::${r.evidenceType}::${r.sourceModule}::${r.sourceRecordId}`
    );
    assert.equal(new Set(firstKeys).size, first.length);

    const skillsRes = await fetch(`${baseUrl}/api/intelligence/skills`, {
      headers: { Cookie: cookieA },
    });
    assert.equal(skillsRes.status, 200);
    const skillsBody = (await skillsRes.json()) as {
      evidence: Array<{ sourceModule: string; sourceRecordId: string }>;
    };
    assert.equal(skillsBody.evidence.length, first.length);
  });

  it('invalidates snapshot on domain mutations, avoids redundant rebuild on fresh read, and rebuilds when stale', async () => {
    // Ordinary read while fresh must NOT increment version
    const read1 = await fetch(`${baseUrl}/api/intelligence/snapshot`, {
      headers: { Cookie: cookieA },
    });
    const body1 = (await read1.json()) as { snapshot: { version: number; freshnessStatus: string } };
    const initialVersion = body1.snapshot.version;

    const read2 = await fetch(`${baseUrl}/api/intelligence/snapshot`, {
      headers: { Cookie: cookieA },
    });
    const body2 = (await read2.json()) as { snapshot: { version: number; freshnessStatus: string } };
    assert.equal(body2.snapshot.version, initialVersion);
    assert.equal(body2.snapshot.freshnessStatus, 'fresh');

    // Submit a new assessment -> marks DB row stale
    const qsRes = await fetch(
      `${baseUrl}/api/assessments/questions?category=oop&difficulty=mixed`,
      { headers: { Cookie: cookieA } }
    );
    const qsBody = (await qsRes.json()) as {
      questions: Array<{ id: string; correctIndex: number }>;
    };
    await fetch(`${baseUrl}/api/assessments/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({
        category: 'oop',
        difficulty: 'mixed',
        questionIds: qsBody.questions.map((q) => q.id),
        answers: qsBody.questions.map(() => 0),
        timeTakenSeconds: 20,
      }),
    });

    const staleRow = getDb()
      .prepare('SELECT is_stale, stale_reason FROM career_snapshots WHERE user_id = ?')
      .get(userAId) as { is_stale: number; stale_reason: string };
    assert.equal(staleRow.is_stale, 1);
    assert.equal(staleRow.stale_reason, 'assessment_submitted');

    // Next read lazily rebuilds cleanly and increments version
    const rebuiltRes = await fetch(`${baseUrl}/api/intelligence/snapshot`, {
      headers: { Cookie: cookieA },
    });
    const rebuiltBody = (await rebuiltRes.json()) as {
      snapshot: { version: number; freshnessStatus: string; assessmentSignals: { totalAttempts: number } };
    };
    assert.equal(rebuiltBody.snapshot.freshnessStatus, 'fresh');
    assert.equal(rebuiltBody.snapshot.version, initialVersion + 1);
    assert.equal(rebuiltBody.snapshot.assessmentSignals.totalAttempts, 2);
  });

  it('enforces strict user isolation across snapshots and evidence endpoints', async () => {
    const regB = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Vikram Menon',
        email: 'vikram.p21@example.com',
        password: 'Password123',
        confirmPassword: 'Password123',
        termsAccepted: true,
      }),
    });
    assert.equal(regB.status, 201);
    cookieB = (regB.headers.get('set-cookie') || '').split(';')[0];
    userBId = ((await regB.json()) as { user: { id: string } }).user.id;

    // Even if User B passes userAId in query/body, endpoints must strictly use authenticated req.user.id
    const bSnapRes = await fetch(`${baseUrl}/api/intelligence/snapshot?userId=${userAId}`, {
      headers: { Cookie: cookieB },
    });
    assert.equal(bSnapRes.status, 200);
    const bSnapBody = (await bSnapRes.json()) as {
      snapshot: { userId: string; profileSummary: { hasActiveResume: boolean }; skillsOverview: unknown[] };
    };
    assert.equal(bSnapBody.snapshot.userId, userBId);
    assert.equal(bSnapBody.snapshot.profileSummary.hasActiveResume, false);
    assert.equal(bSnapBody.snapshot.skillsOverview.length, 0);

    const bRefreshRes = await fetch(`${baseUrl}/api/intelligence/snapshot/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieB },
      body: JSON.stringify({ userId: userAId }),
    });
    assert.equal(bRefreshRes.status, 200);
    const bRefreshBody = (await bRefreshRes.json()) as { snapshot: { userId: string } };
    assert.equal(bRefreshBody.snapshot.userId, userBId);

    // Confirm User A's snapshot was untouched by User B
    const bSkillsRes = await fetch(`${baseUrl}/api/intelligence/skills`, {
      headers: { Cookie: cookieB },
    });
    const bSkillsBody = (await bSkillsRes.json()) as { evidence: unknown[] };
    assert.equal(bSkillsBody.evidence.length, 0);
  });

  it('handles concurrent snapshot requests safely and preserves last valid snapshot as stale on failed rebuild', async () => {
    invalidateCareerSnapshot(userAId, 'concurrency_test');

    // Concurrent lazy reads must coalesce and return identical consistent snapshots
    const concurrentReads = await Promise.all(
      Array.from({ length: 5 }, () => getCareerSnapshot(userAId))
    );
    const versions = new Set(concurrentReads.map((s) => s.version));
    assert.equal(versions.size, 1);
    assert.equal(concurrentReads[0].freshnessStatus, 'fresh');

    // Concurrent explicit refreshes must serialize cleanly without tearing
    const concurrentRefreshes = await Promise.all([
      refreshCareerSnapshot(userAId),
      refreshCareerSnapshot(userAId),
    ]);
    assert.ok(concurrentRefreshes[1].version > concurrentRefreshes[0].version);
    const validVersionBeforeFailure = concurrentRefreshes[1].version;
    const validTimestampBeforeFailure = concurrentRefreshes[1].generatedAt;

    // Simulate a rebuild failure after invalidation -> must preserve previous valid snapshot & mark stale!
    invalidateCareerSnapshot(userAId, 'simulated_outage');
    const failedResult = await refreshCareerSnapshot(userAId, {
      beforePersist: () => {
        throw new Error('Simulated persistence failure');
      },
    });
    assert.equal(failedResult.freshnessStatus, 'stale');
    assert.equal(failedResult.version, validVersionBeforeFailure);
    assert.equal(failedResult.generatedAt, validTimestampBeforeFailure);
    assert.ok(failedResult.lastError.includes('Simulated persistence failure'));
    assert.ok(failedResult.skillsOverview.length > 0);

    // Recover cleanly on subsequent valid refresh
    const recovered = await refreshCareerSnapshot(userAId);
    assert.equal(recovered.freshnessStatus, 'fresh');
    assert.equal(recovered.version, validVersionBeforeFailure + 1);
  });

  it('returns identical job-matching results across discovery and saved-job views and keeps rejection outcome guardrail', async () => {
    // Configure User A job preferences
    await fetch(`${baseUrl}/api/discovery/preferences`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({
        targetRoles: ['Backend Engineer'],
        preferredIndustries: ['SaaS'],
        preferredLocations: ['Bengaluru'],
        minSalaryLpa: 8,
        preferredArrangements: ['hybrid'],
        preferredEmploymentTypes: ['full_time'],
        noticePeriod: 'Immediate',
        immediateJoiner: true,
        careerGoals: 'Grow in backend systems',
      }),
    });

    // Import a discovered job requiring Python, SQL, MySQL (related partial!), and Redis (missing)
    const impRes = await fetch(`${baseUrl}/api/discovery/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({
        title: 'Backend Engineer',
        company: 'ScalePay India',
        location: 'Bengaluru, Karnataka',
        sourceName: 'ScalePay Careers',
        sourceUrl: 'https://scalepay.example.com/careers',
        applyUrl: 'https://scalepay.example.com/apply/1',
        workArrangement: 'hybrid',
        employmentType: 'full_time',
        experienceLevel: 'fresher',
        description: 'Seeking a fresher Backend Engineer with Python, SQL, MySQL, and Redis experience.',
      }),
    });
    assert.equal(impRes.status, 201);
    const impBody = (await impRes.json()) as {
      job: {
        id: string;
        match: {
          score: number;
          classification: string;
          matchedSkills: string[];
          partialMatches: string[];
          missingCriticalSkills: string[];
        };
      };
    };
    discoveredJobId = impBody.job.id;

    // Save the discovered job to tracker
    const saveRes = await fetch(`${baseUrl}/api/discovery/jobs/${discoveredJobId}/save`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({ status: 'applied' }),
    });
    assert.equal(saveRes.status, 201);
    const saveBody = (await saveRes.json()) as {
      job: {
        id: string;
        fitAnalysis: {
          fitScore: number;
          classification: string;
          matchedSkills: string[];
          partialMatches: string[];
          missingCriticalSkills: string[];
        };
      };
    };

    // Fetch via BOTH /api/discovery/jobs/:id AND /api/jobs/:id and assert exact match parity!
    const discDetailRes = await fetch(`${baseUrl}/api/discovery/jobs/${discoveredJobId}`, {
      headers: { Cookie: cookieA },
    });
    const discDetail = (await discDetailRes.json()) as {
      job: {
        match: {
          score: number;
          classification: string;
          matchedSkills: string[];
          partialMatches: string[];
          missingCriticalSkills: string[];
        };
      };
    };

    const savedDetailRes = await fetch(`${baseUrl}/api/jobs/${saveBody.job.id}`, {
      headers: { Cookie: cookieA },
    });
    assert.equal(savedDetailRes.status, 200);
    const savedDetail = (await savedDetailRes.json()) as {
      job: {
        fitAnalysis: {
          fitScore: number;
          classification: string;
          matchedSkills: string[];
          partialMatches: string[];
          missingCriticalSkills: string[];
        };
      };
    };

    assert.equal(savedDetail.job.fitAnalysis.fitScore, discDetail.job.match.score);
    assert.equal(savedDetail.job.fitAnalysis.classification, discDetail.job.match.classification);
    assert.deepEqual(savedDetail.job.fitAnalysis.matchedSkills, discDetail.job.match.matchedSkills);
    assert.deepEqual(savedDetail.job.fitAnalysis.partialMatches, discDetail.job.match.partialMatches);
    assert.deepEqual(
      savedDetail.job.fitAnalysis.missingCriticalSkills,
      discDetail.job.match.missingCriticalSkills
    );
    assert.ok(discDetail.job.match.partialMatches.includes('MySQL'));
    assert.ok(discDetail.job.match.missingCriticalSkills.includes('Redis'));

    // Record rejection outcome -> MUST NOT infer Redis or Python skill deficiency in skill_evidence
    const skillCountBeforeRejection = (await syncUserSkillEvidence(userAId)).length;
    await fetch(`${baseUrl}/api/intelligence/outcomes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({
        targetJobId: saveBody.job.id,
        outcome: 'rejected',
        rejectionReason: 'Role filled internally',
      }),
    });

    const snapAfterRejection = await getCareerSnapshot(userAId);
    assert.equal(snapAfterRejection.outcomeSignals.rejectedCount, 1);
    assert.ok(snapAfterRejection.outcomeSignals.guardrailNote.includes('never treated as proof'));
    assert.equal((await syncUserSkillEvidence(userAId)).length, skillCountBeforeRejection);
  });
});
