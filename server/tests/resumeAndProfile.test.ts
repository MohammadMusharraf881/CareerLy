import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Server } from 'node:http';
import { initDatabase, closeDb } from '../src/db/database.js';
import { createApp } from '../src/app.js';
import { validateResumeFile } from '../src/services/fileValidation.js';
import { calculateProfileCompletion } from '../src/services/completionCalculator.js';
import { createEmptyProfile } from '../src/services/authService.js';

let server: Server;
let baseUrl: string;
let tempDir: string;

// Build a minimal valid PDF containing selectable text
function buildMinimalPdf(text: string): Buffer {
  const escaped = text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const lines = escaped.split('\n');
  let streamContent = 'BT\n/F1 11 Tf\n50 750 Td\n14 TL\n';
  for (const line of lines) {
    streamContent += `(${line}) Tj T*\n`;
  }
  streamContent += 'ET';

  const objects: string[] = [];
  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  objects.push('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');
  objects.push(
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n'
  );
  objects.push(
    `4 0 obj\n<< /Length ${Buffer.byteLength(streamContent, 'utf8')} >>\nstream\n${streamContent}\nendstream\nendobj\n`
  );
  objects.push(
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n'
  );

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
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'careerly-resume-test-'));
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

describe('File Validation', () => {
  it('rejects unsupported formats, empty files, oversized files, and spoofed extensions', () => {
    assert.equal(validateResumeFile('resume.txt', Buffer.from('hello')).valid, false);
    assert.equal(validateResumeFile('resume.doc', Buffer.from('hello')).valid, false);
    assert.equal(validateResumeFile('resume.pdf', Buffer.alloc(0)).valid, false);
    assert.equal(
      validateResumeFile('resume.pdf', Buffer.from('NOT A PDF FILE')).valid,
      false
    );
    assert.equal(
      validateResumeFile('resume.docx', Buffer.from('NOT A ZIP FILE')).valid,
      false
    );
    assert.equal(
      validateResumeFile('big.pdf', Buffer.alloc(6 * 1024 * 1024, '%')).valid,
      false
    );
  });
});

describe('Profile Completion Logic', () => {
  it('does not penalize freshers for lacking work experience', () => {
    const fresher = createEmptyProfile('Ananya Verma', 'ananya@example.com');
    fresher.careerStage = 'student_fresher';
    fresher.personalInfo.phone = '+91 9876543210';
    fresher.personalInfo.location = 'Pune, India';
    fresher.professionalSummary.summary =
      'Computer Science undergraduate passionate about backend systems and cloud engineering.';
    fresher.education = [
      {
        id: '1',
        institution: 'COEP Pune',
        degree: 'B.Tech',
        specialization: 'Computer Engineering',
        startYear: '2021',
        graduationYear: '2025',
        grade: '8.9 CGPA',
      },
    ];
    fresher.skills.languages = ['Python', 'Java', 'SQL'];
    fresher.projects = [
      {
        id: 'p1',
        title: 'Smart Campus Navigator',
        description: 'Built an indoor campus navigation app.',
        technologies: ['React', 'Node.js'],
        url: '',
        contributions: ['Implemented shortest-path routing'],
      },
    ];

    const completion = calculateProfileCompletion(fresher);
    assert.equal(completion.percentage, 100);
  });

  it('does not penalize experienced professionals for lacking academic projects', () => {
    const exp = createEmptyProfile('Rohan Mehta', 'rohan@example.com');
    exp.careerStage = 'experienced_professional';
    exp.personalInfo.phone = '+91 9820012345';
    exp.personalInfo.location = 'Bengaluru, India';
    exp.professionalSummary.summary =
      'Senior Backend Engineer with 6 years of experience building distributed payment systems.';
    exp.education = [
      {
        id: '1',
        institution: 'NIT Surathkal',
        degree: 'B.Tech',
        specialization: 'IT',
        startYear: '2014',
        graduationYear: '2018',
        grade: '8.4',
      },
    ];
    exp.workExperience = [
      {
        id: 'w1',
        company: 'FinTech Corp',
        jobTitle: 'Senior Software Engineer',
        employmentType: 'Full-time',
        startDate: 'Jan 2021',
        endDate: 'Present',
        isCurrent: true,
        responsibilities: ['Led payments API team'],
        achievements: ['Reduced latency by 40%'],
      },
    ];
    exp.skills.languages = ['Go', 'TypeScript', 'SQL'];

    const completion = calculateProfileCompletion(exp);
    assert.equal(completion.percentage, 100);
  });
});

describe('Resume Upload, Extraction, Safe Replacement & Profile Persistence', () => {
  let cookie = '';

  it('registers user, uploads valid PDF, extracts structured data, and saves profile', async () => {
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Vikram Rao',
        email: 'vikram@example.com',
        password: 'Password123',
        confirmPassword: 'Password123',
        termsAccepted: true,
      }),
    });
    assert.equal(regRes.status, 201);
    cookie = (regRes.headers.get('set-cookie') || '').split(';')[0];

    const sampleResumeText = [
      'Vikram Rao',
      'vikram.rao@example.com | +91 98765 43210 | Bengaluru, India',
      'https://github.com/vikramrao | https://linkedin.com/in/vikramrao',
      'PROFESSIONAL SUMMARY',
      'Full-stack developer with experience building TypeScript and React web applications.',
      'EDUCATION',
      'B.Tech in Computer Science, NIT Warangal, 2019 - 2023, CGPA: 8.8/10',
      'SKILLS',
      'Languages: TypeScript, Python, SQL',
      'Frameworks: React, Node.js, Express',
      'Databases: PostgreSQL, MongoDB',
      'PROJECTS',
      'Careerly Prototype | React, Node.js',
      '- Built resume parsing pipeline and user dashboard.',
    ].join('\n');

    const pdfBuf = buildMinimalPdf(sampleResumeText);
    const formData = new FormData();
    formData.append('resume', new Blob([pdfBuf], { type: 'application/pdf' }), 'vikram_resume.pdf');

    const uploadRes = await fetch(`${baseUrl}/api/resume/upload`, {
      method: 'POST',
      headers: { Cookie: cookie },
      body: formData,
    });
    const uploaded = (await uploadRes.json()) as {
      error?: string;
      resume: { originalFilename: string; processingStatus: string };
      extractedProfile: {
        personalInfo: { fullName: string; email: string; location: string };
        skills: { languages: string[]; frameworks: string[]; databases: string[] };
        education: Array<{ degree: string }>;
        projects: Array<{ title: string }>;
      };
    };
    assert.equal(uploadRes.status, 201, JSON.stringify(uploaded));

    assert.equal(uploaded.resume.originalFilename, 'vikram_resume.pdf');
    assert.equal(uploaded.resume.processingStatus, 'review_required');
    assert.equal(uploaded.extractedProfile.personalInfo.email, 'vikram.rao@example.com');
    assert.ok(uploaded.extractedProfile.skills.languages.includes('TypeScript'));
    assert.ok(uploaded.extractedProfile.skills.frameworks.includes('React'));
    assert.ok(uploaded.extractedProfile.education.length >= 1);
    assert.ok(uploaded.extractedProfile.projects.length >= 1);

    // Save confirmed profile with an added manual skill
    uploaded.extractedProfile.skills.databases.push('Redis');
    const saveRes = await fetch(`${baseUrl}/api/profile`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ profile: uploaded.extractedProfile, markResumeSaved: true }),
    });
    assert.equal(saveRes.status, 200);
    const saved = (await saveRes.json()) as {
      profile: { skills: { databases: string[] }; completion: { percentage: number } };
    };
    assert.ok(saved.profile.skills.databases.includes('Redis'));
    assert.ok(saved.profile.completion.percentage >= 80);
  });

  it('preserves existing valid resume and saved profile when a corrupted replacement fails', async () => {
    const corruptedPdf = Buffer.from('%PDF-1.4\n%%EOF\n'); // No readable text
    const formData = new FormData();
    formData.append('resume', new Blob([corruptedPdf], { type: 'application/pdf' }), 'broken.pdf');

    const failRes = await fetch(`${baseUrl}/api/resume/upload`, {
      method: 'POST',
      headers: { Cookie: cookie },
      body: formData,
    });
    assert.equal(failRes.status, 422);

    // Verify original valid resume is still active
    const activeRes = await fetch(`${baseUrl}/api/resume`, {
      headers: { Cookie: cookie },
    });
    const activeBody = (await activeRes.json()) as {
      resume: { originalFilename: string; processingStatus: string };
    };
    assert.equal(activeBody.resume.originalFilename, 'vikram_resume.pdf');
    assert.equal(activeBody.resume.processingStatus, 'profile_saved');

    // Verify saved profile still has Redis
    const profRes = await fetch(`${baseUrl}/api/profile`, {
      headers: { Cookie: cookie },
    });
    const profBody = (await profRes.json()) as {
      profile: { skills: { databases: string[] } };
    };
    assert.ok(profBody.profile.skills.databases.includes('Redis'));
  });
});
