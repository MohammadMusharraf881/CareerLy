import crypto from 'node:crypto';
import { getDb } from '../db/database.js';
import type {
  CompanyIntel,
  DiscoveredJob,
  JobAlert,
  JobAlertCriteria,
  JobAlertNotification,
  JobStatus,
  TargetJob,
} from '../types/index.js';
import { getDiscoveredJobById, searchDiscoveredJobs } from './jobDiscoveryService.js';
import { attachMatchAndSavedState, getJobPreferences } from './jobMatchingService.js';
import { getTargetJob } from './jobService.js';
import { invalidateCareerSnapshot } from './snapshotInvalidation.js';
import { INDIA_COMPANIES_DIRECTORY, type CompanyCategory } from '../data/indiaCompaniesDirectory.js';
import { normalizeCompanyKey, normalizeLocationQuery } from './indiaLocations.js';

export function logJobActivity(
  userId: string,
  jobId: string,
  action: 'viewed' | 'saved' | 'applied' | 'compared' | 'reported',
  metadata: Record<string, unknown> = {}
): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO job_activity_log (id, user_id, job_id, action, metadata_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(crypto.randomUUID(), userId, jobId, action, JSON.stringify(metadata), new Date().toISOString());
}

export function saveDiscoveredJobToTracker(
  userId: string,
  discoveredJobId: string,
  options: { status?: JobStatus; notes?: string; followUpDate?: string; resumeVersionId?: string | null } = {}
): TargetJob | null {
  const discovered = getDiscoveredJobById(discoveredJobId);
  if (!discovered) return null;

  const db = getDb();
  const existing = db
    .prepare('SELECT id, status FROM target_jobs WHERE user_id = ? AND discovered_job_id = ?')
    .get(userId, discoveredJobId) as { id: string; status: string } | undefined;

  const now = new Date().toISOString();
  const status: JobStatus = options.status ?? 'saved';

  if (existing) {
    db.prepare(
      `UPDATE target_jobs
       SET status = COALESCE(?, status),
           notes = COALESCE(?, notes),
           follow_up_date = COALESCE(?, follow_up_date),
           resume_version_id = COALESCE(?, resume_version_id),
           updated_at = ?
       WHERE id = ? AND user_id = ?`
    ).run(
      options.status ?? null,
      options.notes ?? null,
      options.followUpDate ?? null,
      options.resumeVersionId ?? null,
      now,
      existing.id,
      userId
    );
    if (options.status && options.status !== existing.status) {
      db.prepare(
        `INSERT INTO application_status_history (id, user_id, target_job_id, from_status, to_status, changed_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(crypto.randomUUID(), userId, existing.id, existing.status, options.status, now);
    }
    if (status === 'applied') {
      logJobActivity(userId, discoveredJobId, 'applied');
    }
    invalidateCareerSnapshot(userId, 'discovered_job_updated');
    return getTargetJob(userId, existing.id);
  }

  const id = crypto.randomUUID();
  db.prepare(
    `INSERT INTO target_jobs (
      id, user_id, title, company, location, description, extracted_requirements_json,
      status, discovered_job_id, notes, follow_up_date, resume_version_id, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    userId,
    discovered.title,
    discovered.company,
    discovered.location,
    discovered.description,
    JSON.stringify(discovered.extractedRequirements),
    status,
    discoveredJobId,
    options.notes ?? '',
    options.followUpDate ?? '',
    options.resumeVersionId ?? null,
    now,
    now
  );

  db.prepare(
    `INSERT INTO application_status_history (id, user_id, target_job_id, from_status, to_status, changed_at)
     VALUES (?, ?, ?, NULL, ?, ?)`
  ).run(crypto.randomUUID(), userId, id, status, now);

  logJobActivity(userId, discoveredJobId, status === 'applied' ? 'applied' : 'saved');
  invalidateCareerSnapshot(userId, 'discovered_job_saved');
  return getTargetJob(userId, id);
}

export function compareJobs(userId: string, jobIds: string[]) {
  const rawJobs = jobIds
    .map((id) => getDiscoveredJobById(id))
    .filter((j): j is DiscoveredJob => Boolean(j));

  if (rawJobs.length < 2) {
    return null;
  }

  const jobs = attachMatchAndSavedState(userId, rawJobs);
  const prefs = getJobPreferences(userId);
  jobs.forEach((j) => logJobActivity(userId, j.id, 'compared'));

  const sortedByScore = [...jobs].sort((a, b) => (b.match?.score ?? 0) - (a.match?.score ?? 0));
  const mostAligned = sortedByScore[0];
  const mostPrepNeeded = [...jobs].sort(
    (a, b) =>
      (b.match?.missingCriticalSkills.length ?? 0) - (a.match?.missingCriticalSkills.length ?? 0)
  )[0];

  const goalAligned =
    jobs.find((j) =>
      prefs.targetRoles.some((r) => j.title.toLowerCase().includes(r.toLowerCase()))
    ) ?? mostAligned;

  const tradeoffs: string[] = [];
  if (mostAligned.id !== mostPrepNeeded.id) {
    tradeoffs.push(
      `${mostAligned.title} at ${mostAligned.company} aligns better with your current skills (${mostAligned.match?.score}%), whereas ${mostPrepNeeded.title} requires addressing ${mostPrepNeeded.match?.missingCriticalSkills.length ?? 0} critical skill gap(s).`
    );
  }
  const arrangements = Array.from(new Set(jobs.map((j) => j.workArrangement)));
  if (arrangements.length > 1) {
    tradeoffs.push(`Work arrangements differ across selected jobs (${arrangements.join(' vs ')}).`);
  }

  return {
    jobs,
    summary: {
      mostAlignedJobId: mostAligned.id,
      mostAlignedLabel: `${mostAligned.title} (${mostAligned.company})`,
      goalAlignedJobId: goalAligned.id,
      goalAlignedLabel: `${goalAligned.title} (${goalAligned.company})`,
      mostPrepJobId: mostPrepNeeded.id,
      mostPrepLabel: `${mostPrepNeeded.title} (${mostPrepNeeded.company})`,
      tradeoffs,
    },
  };
}

// ==========================================
// Smart Job Alerts
// ==========================================

export function createJobAlert(
  userId: string,
  input: {
    name: string;
    criteria: JobAlertCriteria;
    frequency: 'instant' | 'daily' | 'weekly';
    inAppEnabled?: boolean;
    emailEnabled?: boolean;
  }
): JobAlert {
  const db = getDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO job_alerts (id, user_id, name, criteria_json, frequency, in_app_enabled, email_enabled, is_active, last_run_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1, NULL, ?)`
  ).run(
    id,
    userId,
    input.name.trim(),
    JSON.stringify(input.criteria),
    input.frequency,
    input.inAppEnabled === false ? 0 : 1,
    input.emailEnabled ? 1 : 0,
    now
  );

  runJobAlertsForUser(userId);
  return listJobAlerts(userId).find((a) => a.id === id)!;
}

export function listJobAlerts(userId: string): JobAlert[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM job_alerts WHERE user_id = ? ORDER BY created_at DESC')
    .all(userId) as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: String(r.id),
    userId: String(r.user_id),
    name: String(r.name),
    criteria: JSON.parse(String(r.criteria_json)) as JobAlertCriteria,
    frequency: r.frequency as JobAlert['frequency'],
    inAppEnabled: Number(r.in_app_enabled) === 1,
    emailEnabled: Number(r.email_enabled) === 1,
    isActive: Number(r.is_active) === 1,
    lastRunAt: r.last_run_at ? String(r.last_run_at) : null,
    createdAt: String(r.created_at),
  }));
}

export function toggleJobAlert(userId: string, alertId: string, isActive: boolean): JobAlert | null {
  const db = getDb();
  const res = db
    .prepare('UPDATE job_alerts SET is_active = ? WHERE id = ? AND user_id = ?')
    .run(isActive ? 1 : 0, alertId, userId);
  if (res.changes === 0) return null;
  return listJobAlerts(userId).find((a) => a.id === alertId) ?? null;
}

export function deleteJobAlert(userId: string, alertId: string): boolean {
  const db = getDb();
  const res = db.prepare('DELETE FROM job_alerts WHERE id = ? AND user_id = ?').run(alertId, userId);
  return res.changes > 0;
}

export function runJobAlertsForUser(userId: string): number {
  const db = getDb();
  const alerts = listJobAlerts(userId).filter((a) => a.isActive && a.inAppEnabled);
  if (alerts.length === 0) return 0;

  let createdCount = 0;
  const now = new Date().toISOString();

  for (const alert of alerts) {
    const { jobs } = searchDiscoveredJobs({
      query: alert.criteria.query || alert.criteria.roles?.[0],
      skills: alert.criteria.skills,
      location: alert.criteria.locations?.[0],
      minSalaryLpa: alert.criteria.minSalaryLpa ?? undefined,
      limit: 20,
    });

    for (const job of jobs) {
      const res = db
        .prepare(
          `INSERT OR IGNORE INTO job_alert_notifications (id, user_id, alert_id, job_id, message, is_read, created_at)
           VALUES (?, ?, ?, ?, ?, 0, ?)`
        )
        .run(
          crypto.randomUUID(),
          userId,
          alert.id,
          job.id,
          `Alert "${alert.name}": ${job.title} at ${job.company} (${job.location || 'Remote'})`,
          now
        );
      if (res.changes > 0) createdCount++;
    }

    db.prepare('UPDATE job_alerts SET last_run_at = ? WHERE id = ?').run(now, alert.id);
  }

  return createdCount;
}

export function listAlertNotifications(userId: string): JobAlertNotification[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT n.*, j.title as job_title, j.company
       FROM job_alert_notifications n
       JOIN discovered_jobs j ON j.id = n.job_id
       WHERE n.user_id = ?
       ORDER BY n.created_at DESC
       LIMIT 50`
    )
    .all(userId) as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: String(r.id),
    alertId: String(r.alert_id),
    jobId: String(r.job_id),
    jobTitle: String(r.job_title),
    company: String(r.company),
    message: String(r.message),
    isRead: Number(r.is_read) === 1,
    createdAt: String(r.created_at),
  }));
}

export function markAlertNotificationRead(userId: string, notifId: string): void {
  const db = getDb();
  db.prepare('UPDATE job_alert_notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(
    notifId,
    userId
  );
}

// ==========================================
// Company Intelligence
// ==========================================

export interface CompanyDirectoryFilters {
  origin?: 'indian' | 'global_in_india';
  category?: CompanyCategory;
  location?: string;
  search?: string;
  hiringOnly?: boolean;
}

export interface EnrichedCompanyIntel extends CompanyIntel {
  origin: 'indian' | 'global_in_india' | 'discovered';
  category: CompanyCategory | 'other';
  headquarters: string;
  indianLocations: string[];
  isCurated: boolean;
  isActivelyHiring: boolean;
}

export function listCompanies(filters: CompanyDirectoryFilters = {}): EnrichedCompanyIntel[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT c.*, COUNT(j.id) as open_count
       FROM companies c
       LEFT JOIN discovered_jobs j ON lower(j.company) = lower(c.name) AND j.freshness_status != 'expired'
       GROUP BY c.id
       ORDER BY open_count DESC, c.name ASC`
    )
    .all() as Array<Record<string, unknown>>;

  const jobCountsByKey = new Map<string, number>();
  const dbCountRows = db
    .prepare(
      `SELECT company, COUNT(*) as cnt FROM discovered_jobs
       WHERE freshness_status != 'expired'
       GROUP BY lower(company)`
    )
    .all() as Array<{ company: string; cnt: number }>;

  for (const r of dbCountRows) {
    const key = normalizeCompanyKey(r.company);
    jobCountsByKey.set(key, (jobCountsByKey.get(key) ?? 0) + Number(r.cnt));
  }

  const mergedByKey = new Map<string, EnrichedCompanyIntel>();

  // 1. Seed curated recognizable Indian & global-in-India employers (directory presence != active hiring)
  for (const curated of INDIA_COMPANIES_DIRECTORY) {
    const key = normalizeCompanyKey(curated.name);
    const verifiedOpenCount = jobCountsByKey.get(key) ?? 0;
    mergedByKey.set(key, {
      id: `curated-${key}`,
      name: curated.name,
      industry: curated.industry,
      website: curated.website,
      careersUrl: curated.careersUrl,
      location: curated.indianLocations.slice(0, 4).join(', '),
      overview: curated.overview,
      sourceName: 'Official Company Careers Directory',
      sourceDate: new Date().toISOString().slice(0, 10),
      openOpportunitiesCount: verifiedOpenCount,
      origin: curated.origin,
      category: curated.category,
      headquarters: curated.headquarters,
      indianLocations: curated.indianLocations,
      isCurated: true,
      isActivelyHiring: verifiedOpenCount > 0,
    });
  }

  // 2. Include additional discovered companies without duplicating curated entries
  for (const r of rows) {
    const name = String(r.name);
    const key = normalizeCompanyKey(name);
    if (!key || mergedByKey.has(key)) continue;
    const openCount = Number(r.open_count || 0);
    mergedByKey.set(key, {
      id: String(r.id),
      name,
      industry: String(r.industry || 'Technology'),
      website: String(r.website || ''),
      careersUrl: String(r.careers_url || ''),
      location: String(r.location || ''),
      overview: String(r.overview || ''),
      sourceName: String(r.source_name),
      sourceDate: String(r.source_date),
      openOpportunitiesCount: openCount,
      origin: 'discovered',
      category: 'other',
      headquarters: '',
      indianLocations: [],
      isCurated: false,
      isActivelyHiring: openCount > 0,
    });
  }

  let list = Array.from(mergedByKey.values());

  if (filters.origin) {
    list = list.filter((c) => c.origin === filters.origin);
  }
  if (filters.category) {
    list = list.filter((c) => c.category === filters.category);
  }
  if (filters.hiringOnly) {
    list = list.filter((c) => c.isActivelyHiring);
  }
  if (filters.location?.trim()) {
    const locNorm = normalizeLocationQuery(filters.location).toLowerCase();
    list = list.filter(
      (c) =>
        c.indianLocations.some((l) => l.toLowerCase().includes(locNorm)) ||
        c.location.toLowerCase().includes(locNorm)
    );
  }
  if (filters.search?.trim()) {
    const q = filters.search.trim().toLowerCase();
    list = list.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.industry.toLowerCase().includes(q) ||
        c.overview.toLowerCase().includes(q)
    );
  }

  list.sort((a, b) => {
    if (b.openOpportunitiesCount !== a.openOpportunitiesCount) {
      return b.openOpportunitiesCount - a.openOpportunitiesCount;
    }
    if (a.isCurated !== b.isCurated) return a.isCurated ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  return list;
}

// ==========================================
// Job Discovery Analytics
// ==========================================

export function getDiscoveryAnalytics(userId: string) {
  const db = getDb();
  const { jobs: allDiscovered } = searchDiscoveredJobs({ limit: 500, includeExpired: true });
  const enriched = attachMatchAndSavedState(userId, allDiscovered);

  const activityRows = db
    .prepare('SELECT action, COUNT(*) as cnt FROM job_activity_log WHERE user_id = ? GROUP BY action')
    .all(userId) as Array<{ action: string; cnt: number }>;

  const activityCounts: Record<string, number> = {};
  for (const r of activityRows) {
    activityCounts[r.action] = r.cnt;
  }

  const savedJobs = db
    .prepare('SELECT status FROM target_jobs WHERE user_id = ?')
    .all(userId) as Array<{ status: string }>;

  const statusBreakdown: Record<string, number> = {};
  for (const s of savedJobs) {
    statusBreakdown[s.status] = (statusBreakdown[s.status] ?? 0) + 1;
  }

  const byIndustry: Record<string, number> = {};
  const byLocation: Record<string, number> = {};
  const byExperience: Record<string, number> = {};
  const requiredSkillFreq: Record<string, number> = {};
  const missingSkillFreq: Record<string, number> = {};
  const recommendationCategories: Record<string, number> = {};

  for (const job of enriched) {
    byIndustry[job.industry || 'Other'] = (byIndustry[job.industry || 'Other'] ?? 0) + 1;
    const locKey = job.city || job.country || 'Unspecified';
    byLocation[locKey] = (byLocation[locKey] ?? 0) + 1;
    byExperience[job.experienceLevel] = (byExperience[job.experienceLevel] ?? 0) + 1;

    for (const s of job.extractedRequirements.requiredSkills) {
      requiredSkillFreq[s] = (requiredSkillFreq[s] ?? 0) + 1;
    }
    if (job.match) {
      recommendationCategories[job.match.recommendationCategory] =
        (recommendationCategories[job.match.recommendationCategory] ?? 0) + 1;
      for (const m of job.match.missingCriticalSkills) {
        missingSkillFreq[m] = (missingSkillFreq[m] ?? 0) + 1;
      }
    }
  }

  const topEntries = (map: Record<string, number>, limit = 6) =>
    Object.entries(map)
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([name, count]) => ({ name, count }));

  return {
    jobsDiscovered: allDiscovered.length,
    jobsViewed: activityCounts['viewed'] ?? 0,
    jobsSaved: savedJobs.length,
    jobsApplied:
      (statusBreakdown['applied'] ?? 0) +
      (statusBreakdown['assessment'] ?? 0) +
      (statusBreakdown['interview'] ?? 0) +
      (statusBreakdown['interviewing'] ?? 0) +
      (statusBreakdown['offer'] ?? 0) +
      (statusBreakdown['offer_received'] ?? 0),
    statusBreakdown,
    byIndustry: topEntries(byIndustry),
    byLocation: topEntries(byLocation),
    byExperience: topEntries(byExperience),
    mostCommonRequiredSkills: topEntries(requiredSkillFreq, 8),
    mostCommonMissingSkills: topEntries(missingSkillFreq, 8),
    recommendationCategories,
  };
}
