import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { initDatabase, closeDb } from '../src/db/database.js';
import {
  inferIndianLocationParts,
  matchesIndianLocationFilter,
  normalizeCompanyKey,
  normalizeLocationQuery,
} from '../src/services/indiaLocations.js';
import {
  normalizeAndUpsertJob,
  searchDiscoveredJobs,
  syncPublicJobFeeds,
} from '../src/services/jobDiscoveryService.js';
import { listCompanies } from '../src/services/discoveryIntelligenceService.js';
import { INDIA_COMPANIES_DIRECTORY } from '../src/data/indiaCompaniesDirectory.js';
import { getIntegrationStatus } from '../src/config/env.js';

let tempDir: string;

before(() => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'careerly-p10-india-'));
  process.env.CAREERLY_DATA_DIR = tempDir;
  initDatabase(path.join(tempDir, 'test.db'));
});

after(() => {
  closeDb();
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe('Phase 10 — India Job Market Correction & Company Directory', () => {
  it('normalizes Indian city aliases, Delhi NCR, Remote India, Hybrid India, and global remote', () => {
    assert.equal(normalizeLocationQuery('Bangalore'), 'Bengaluru');
    assert.equal(normalizeLocationQuery('bengaluru'), 'Bengaluru');
    assert.equal(normalizeLocationQuery('Gurgaon'), 'Gurugram');
    assert.equal(normalizeLocationQuery('Delhi NCR'), 'Delhi NCR');
    assert.equal(normalizeLocationQuery('Remote India'), 'Remote — India');
    assert.equal(normalizeLocationQuery('Hybrid India'), 'Hybrid — India');
    assert.equal(normalizeLocationQuery('Pan-India'), 'India');

    assert.deepEqual(inferIndianLocationParts('Bangalore, Karnataka'), {
      city: 'Bengaluru',
      state: 'Karnataka',
      country: 'India',
    });
    assert.deepEqual(inferIndianLocationParts('Gurgaon, India'), {
      city: 'Gurugram',
      state: 'Haryana',
      country: 'India',
    });
    assert.deepEqual(inferIndianLocationParts('Remote, India'), {
      city: 'Remote — India',
      state: '',
      country: 'India',
    });
    assert.deepEqual(inferIndianLocationParts('Worldwide / Remote'), {
      city: 'Remote',
      state: '',
      country: 'Global / Remote',
    });
  });

  it('filters Bengaluru strictly, expands Delhi NCR, separates worldwide remote, and provides alternatives', async () => {
    await normalizeAndUpsertJob({
      externalId: 'blr-1',
      sourceName: 'Official Company Careers',
      sourceType: 'company_career_page',
      sourceUrl: 'https://razorpay.com/jobs/',
      applyUrl: 'https://razorpay.com/jobs/',
      title: 'Backend Engineer',
      company: 'Razorpay',
      location: 'Bangalore, Karnataka',
      workArrangement: 'hybrid',
      description: 'Build payment APIs in Go and PostgreSQL.',
      publishedAt: new Date().toISOString(),
    });

    await normalizeAndUpsertJob({
      externalId: 'hyd-1',
      sourceName: 'Official Company Careers',
      sourceType: 'company_career_page',
      sourceUrl: 'https://jobs.careers.microsoft.com/',
      applyUrl: 'https://jobs.careers.microsoft.com/',
      title: 'Data Scientist',
      company: 'Microsoft',
      location: 'Hyderabad, Telangana',
      workArrangement: 'hybrid',
      description: 'Apply ML and Python at scale.',
      publishedAt: new Date().toISOString(),
    });

    await normalizeAndUpsertJob({
      externalId: 'noida-1',
      sourceName: 'Official Company Careers',
      sourceType: 'company_career_page',
      sourceUrl: 'https://careers.adobe.com/',
      applyUrl: 'https://careers.adobe.com/',
      title: 'Software Engineer',
      company: 'Adobe',
      location: 'Noida, Uttar Pradesh',
      workArrangement: 'hybrid',
      description: 'Build creative cloud services.',
      publishedAt: new Date().toISOString(),
    });

    await normalizeAndUpsertJob({
      externalId: 'world-1',
      sourceName: 'Remotive Public API',
      sourceType: 'public_api',
      sourceUrl: 'https://remotive.com/api/remote-jobs',
      applyUrl: 'https://remotive.com/remote-jobs/example',
      title: 'Global Remote Dev',
      company: 'Worldwide Example Co',
      location: 'Worldwide',
      workArrangement: 'remote',
      description: 'Remote role open globally.',
      publishedAt: new Date().toISOString(),
    });

    const blrResults = await searchDiscoveredJobs({ location: 'Bengaluru' });
    assert.equal(blrResults.total, 1);
    assert.equal(blrResults.jobs[0].company, 'Razorpay');

    // Alias 'Bangalore' returns the same Bengaluru job
    const bangaloreAlias = await searchDiscoveredJobs({ location: 'Bangalore' });
    assert.equal(bangaloreAlias.total, 1);
    assert.equal(bangaloreAlias.jobs[0].company, 'Razorpay');

    // Delhi NCR includes Noida
    const ncrResults = await searchDiscoveredJobs({ location: 'Delhi NCR' });
    assert.equal(ncrResults.total, 1);
    assert.equal(ncrResults.jobs[0].company, 'Adobe');

    // Worldwide remote is NOT misclassified as Bengaluru or Remote — India
    assert.equal(
      matchesIndianLocationFilter(
        { location: 'Worldwide', city: 'Remote', state: '', country: 'Global / Remote', workArrangement: 'remote' },
        'Bengaluru'
      ),
      false
    );
    assert.equal(
      matchesIndianLocationFilter(
        { location: 'Worldwide', city: 'Remote', state: '', country: 'Global / Remote', workArrangement: 'remote' },
        'Remote — India'
      ),
      false
    );

    // City with zero verified openings returns alternatives and explanatory message
    const emptyJaipur = await searchDiscoveredJobs({ location: 'Jaipur' });
    assert.equal(emptyJaipur.total, 0);
    assert.ok(emptyJaipur.alternatives.includes('Remote — India'));
    assert.ok(emptyJaipur.emptyMessage.includes('Jaipur'));
  });

  it('deduplicates repeated listings cleanly', async () => {
    const first = await normalizeAndUpsertJob({
      externalId: 'dup-a',
      sourceName: 'Source A',
      sourceType: 'public_api',
      sourceUrl: 'https://example.com/a',
      applyUrl: 'https://example.com/a',
      title: 'Java Developer',
      company: 'Infosys',
      location: 'Chennai, India',
      description: 'Java Spring Boot microservices role.',
      publishedAt: new Date().toISOString(),
    });
    const second = await normalizeAndUpsertJob({
      externalId: 'dup-b',
      sourceName: 'Source B',
      sourceType: 'public_api',
      sourceUrl: 'https://example.com/b',
      applyUrl: 'https://example.com/b',
      title: 'Java Developer',
      company: 'Infosys',
      location: 'Chennai, India',
      description: 'Java Spring Boot microservices role updated.',
      publishedAt: new Date().toISOString(),
    });
    assert.equal(first.id, second.id);
  });

  it('serves curated Indian & global-in-India companies with no duplicates and evidence-based hiring status', async () => {
    const seen = new Set<string>();
    for (const c of INDIA_COMPANIES_DIRECTORY) {
      const key = normalizeCompanyKey(c.name);
      assert.ok(!seen.has(key), `Duplicate curated company: ${c.name}`);
      seen.add(key);
      assert.ok(c.careersUrl.startsWith('https://'), `Invalid careers URL for ${c.name}`);
    }

    const companies = await listCompanies();
    const names = new Set(companies.map((c) => c.name));
    for (const mustHave of ['TCS', 'Infosys', 'Flipkart', 'Razorpay', 'Google', 'Microsoft', 'Amazon', 'Accenture', 'JPMorgan Chase']) {
      assert.ok(names.has(mustHave), `Missing curated company ${mustHave}`);
    }

    // Razorpay has 1 verified active job inserted above; TCS has 0 -> must NOT be marked hiring!
    const razorpay = companies.find((c) => c.name === 'Razorpay')!;
    const tcs = companies.find((c) => c.name === 'TCS')!;
    assert.equal(razorpay.isActivelyHiring, true);
    assert.equal(razorpay.openOpportunitiesCount, 1);
    assert.equal(tcs.isActivelyHiring, false);
    assert.equal(tcs.openOpportunitiesCount, 0);

    const hiringOnly = await listCompanies({ hiringOnly: true });
    assert.ok(hiringOnly.every((c) => c.openOpportunitiesCount > 0));
  });

  it('reports optional Adzuna & Jooble India providers safely without crashing when unconfigured', async () => {
    const savedAdzunaId = process.env.ADZUNA_APP_ID;
    const savedAdzunaKey = process.env.ADZUNA_APP_KEY;
    const savedJooble = process.env.JOOBLE_API_KEY;
    delete process.env.ADZUNA_APP_ID;
    delete process.env.ADZUNA_APP_KEY;
    delete process.env.JOOBLE_API_KEY;

    try {
      const status = getIntegrationStatus();
      assert.equal(status.integrations.adzunaIndiaConfigured, false);
      assert.equal(status.integrations.joobleIndiaConfigured, false);

      const res = await syncPublicJobFeeds('Software Engineer', 'Bengaluru');
      assert.ok(res.skippedOptional.some((s) => s.includes('Adzuna India')));
      assert.ok(res.skippedOptional.some((s) => s.includes('Jooble India')));
    } finally {
      if (savedAdzunaId !== undefined) process.env.ADZUNA_APP_ID = savedAdzunaId;
      if (savedAdzunaKey !== undefined) process.env.ADZUNA_APP_KEY = savedAdzunaKey;
      if (savedJooble !== undefined) process.env.JOOBLE_API_KEY = savedJooble;
    }
  });
});
