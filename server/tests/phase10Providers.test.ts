import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { normalizeYouth4workJob } from '../src/services/jobs/providers/youth4workProvider.js';
import { normalizeHimalayasJob } from '../src/services/jobs/providers/himalayasProvider.js';
import { normalizeGreenhouseJob } from '../src/services/jobs/providers/greenhouseProvider.js';
import { normalizeLeverJob } from '../src/services/jobs/providers/leverProvider.js';
import {
  buildExternalSearchLinks,
  deduplicateCommonJobs,
  searchUnifiedIndianJobs,
} from '../src/services/jobs/jobSearchService.js';
import type { JobProvider } from '../src/services/jobs/types.js';
import { getStorageProvider } from '../src/services/storageService.js';

describe('Modular India Job Providers & Vercel/Supabase Storage Readiness', () => {
  it('normalizes Youth4work public job listings accurately without inventing fields', () => {
    const job = normalizeYouth4workJob({
      id: 248686,
      title: 'Python Developer Intern',
      company: 'Tech India Labs',
      city: 'Bangalore',
      type: 'Internship',
      experience: 'Fresher',
      salary: '₹15,000/month',
      url: 'https://www.youth4work.com/jobs/248686',
    });
    assert.ok(job);
    assert.equal(job.provider, 'youth4work');
    assert.equal(job.city, 'Bengaluru');
    assert.equal(job.country, 'India');
    assert.equal(job.salaryCurrency, 'INR');
    assert.equal(job.salaryMin, null);
    assert.equal(job.applicationUrl, 'https://www.youth4work.com/jobs/248686');
  });

  it('normalizes Himalayas remote jobs, separates India vs Worldwide, and drops expired entries', () => {
    const futureSec = Math.floor(Date.now() / 1000) + 86400 * 7;
    const pastSec = Math.floor(Date.now() / 1000) - 86400;

    const indiaRemote = normalizeHimalayasJob({
      guid: 'https://himalayas.app/jobs/1',
      title: 'Backend Engineer',
      companyName: 'CloudCo',
      locationRestrictions: ['IN'],
      minSalary: 50000,
      maxSalary: 70000,
      currency: 'USD',
      salaryPeriod: 'yearly',
      expiryDate: futureSec,
      applicationLink: 'https://cloudco.example.com/apply/1',
    });
    assert.ok(indiaRemote);
    assert.equal(indiaRemote.country, 'India');
    assert.equal(indiaRemote.city, 'Remote — India');
    assert.equal(indiaRemote.salaryCurrency, 'USD');
    assert.equal(indiaRemote.salaryPeriod, 'yearly');

    const expired = normalizeHimalayasJob({
      guid: 'https://himalayas.app/jobs/expired',
      title: 'Old Role',
      expiryDate: pastSec,
      applicationLink: 'https://cloudco.example.com/expired',
    });
    assert.equal(expired, null);
  });

  it('normalizes Greenhouse and Lever public postings accurately', () => {
    const gh = normalizeGreenhouseJob('Razorpay', {
      id: 901,
      title: 'Frontend Engineer',
      location: { name: 'Bengaluru, India' },
      absolute_url: 'https://boards.greenhouse.io/razorpay/jobs/901',
      content: '<p>Build React apps.</p>',
    });
    assert.ok(gh);
    assert.equal(gh.provider, 'greenhouse');
    assert.equal(gh.city, 'Bengaluru');
    assert.equal(gh.country, 'India');

    const lv = normalizeLeverJob('Meesho', {
      id: 'abc-123',
      text: 'Data Analyst',
      categories: { location: 'Bangalore', commitment: 'Full-time' },
      applyUrl: 'https://jobs.lever.co/meesho/abc-123/apply',
      workplaceType: 'hybrid',
    });
    assert.ok(lv);
    assert.equal(lv.provider, 'lever');
    assert.equal(lv.workplaceType, 'hybrid');
    assert.equal(lv.city, 'Bengaluru');
  });

  it('isolates provider failures, deduplicates results, and builds external search links', async () => {
    const okJob = normalizeYouth4workJob({
      id: 1,
      title: 'Java Developer',
      company: 'TCS',
      city: 'Pune',
      url: 'https://www.youth4work.com/jobs/1',
    })!;

    const failingProvider: JobProvider = {
      id: 'himalayas',
      name: 'Failing Mock',
      async searchJobs() {
        throw new Error('Provider timeout');
      },
      getProviderStatus() {
        return {
          id: 'himalayas',
          name: 'Failing Mock',
          enabled: true,
          requiresApiKey: false,
          configured: true,
          coverageNote: '',
          lastSuccessAt: null,
          lastResultCount: 0,
          lastError: 'Provider timeout',
          rateLimitState: 'unknown',
        };
      },
    };

    const okProvider: JobProvider = {
      id: 'youth4work',
      name: 'Youth4work Mock',
      async searchJobs() {
        return { jobs: [okJob, okJob], hasMore: false };
      },
      getProviderStatus() {
        return {
          id: 'youth4work',
          name: 'Youth4work Mock',
          enabled: true,
          requiresApiKey: false,
          configured: true,
          coverageNote: '',
          lastSuccessAt: new Date().toISOString(),
          lastResultCount: 2,
          lastError: null,
          rateLimitState: 'ok',
        };
      },
    };

    const res = await searchUnifiedIndianJobs(
      { query: 'Java', location: 'Pune' },
      { skipCache: true, providerList: [failingProvider, okProvider] }
    );
    assert.equal(res.jobs.length, 1);
    assert.equal(res.duplicatesRemoved, 1);
    assert.equal(res.externalSearchLinks.length, 4);
    assert.deepEqual(
      res.externalSearchLinks.map((l) => l.platform),
      ['LinkedIn Jobs', 'Naukri', 'Indeed India', 'Unstop']
    );

    const ext = buildExternalSearchLinks('Data Analyst', 'Bangalore');
    assert.ok(ext[0].url.includes('Bengaluru'));

    const d = deduplicateCommonJobs([okJob, okJob]);
    assert.equal(d.duplicatesRemoved, 1);
  });

  it('uses local storage provider safely when Supabase Storage env vars are unset', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'careerly-storage-test-'));
    const prevDir = process.env.CAREERLY_DATA_DIR;
    const prevUrl = process.env.SUPABASE_URL;
    const prevKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    process.env.CAREERLY_DATA_DIR = tmp;
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;

    try {
      const storage = getStorageProvider();
      assert.equal(storage.mode, 'local');
      const objPath = await storage.upload('user-1', 'resume.pdf', Buffer.from('%PDF-1.4\nhi'), 'application/pdf');
      assert.equal(objPath, 'user-1/resume.pdf');
      await storage.remove('user-1', objPath);
    } finally {
      if (prevDir !== undefined) process.env.CAREERLY_DATA_DIR = prevDir;
      else delete process.env.CAREERLY_DATA_DIR;
      if (prevUrl !== undefined) process.env.SUPABASE_URL = prevUrl;
      if (prevKey !== undefined) process.env.SUPABASE_SERVICE_ROLE_KEY = prevKey;
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
