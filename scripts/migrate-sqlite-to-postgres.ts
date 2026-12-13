#!/usr/bin/env node
/**
 * Safe SQLite -> Supabase PostgreSQL data migration script.
 * Reads the local SQLite database strictly read-only (never deletes or modifies it).
 * Uses Supabase REST API with SUPABASE_SERVICE_ROLE_KEY so no native pg binary is required.
 *
 * Usage:
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node --import tsx scripts/migrate-sqlite-to-postgres.ts [sqlitePath]
 */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const TABLE_ORDER = [
  'users',
  'sessions',
  'resumes',
  'resume_extractions',
  'career_profiles',
  'discovered_jobs',
  'companies',
  'target_jobs',
  'resume_versions',
  'learning_roadmaps',
  'interview_questions',
  'interview_practice_history',
  'mock_interviews',
  'assessment_attempts',
  'bookmarked_assessment_questions',
  'assistant_messages',
  'job_preferences',
  'job_alerts',
  'job_alert_notifications',
  'job_activity_log',
  'application_status_history',
  'application_outcomes',
  'next_best_actions_state',
  'career_goals',
  'analytics_preferences',
  'career_portfolios',
  'learning_resource_progress',
  'mentors',
  'mentoring_sessions',
  'institutions',
  'institution_memberships',
  'institution_opportunities',
  'employers',
  'employer_jobs',
  'employer_applications',
  'transition_plans',
  'user_ecosystem_settings',
  'ecosystem_audit_logs',
  'api_usage_logs',
  'skill_evidence',
  'career_snapshots',
];

async function upsertBatch(
  supabaseUrl: string,
  serviceKey: string,
  table: string,
  rows: Record<string, unknown>[]
): Promise<number> {
  if (rows.length === 0) return 0;
  const endpoint = `${supabaseUrl.replace(/\/$/, '')}/rest/v1/${table}`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${serviceKey}`,
      apikey: serviceKey,
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates,return=minimal',
    },
    body: JSON.stringify(rows),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Failed migrating ${table} (HTTP ${res.status}): ${errText}`);
  }
  return rows.length;
}

async function main() {
  const supabaseUrl = (process.env.SUPABASE_URL || '').trim();
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const sqlitePath = path.resolve(
    process.argv[2] || path.join(process.cwd(), 'server', 'data', 'careerly.db')
  );

  if (!supabaseUrl || !serviceKey) {
    console.error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY before running migration.');
    process.exit(1);
  }
  if (!fs.existsSync(sqlitePath)) {
    console.error(`Source SQLite database not found at ${sqlitePath}`);
    process.exit(1);
  }

  const db = new DatabaseSync(sqlitePath, { readOnly: true });
  const report: Array<{ table: string; sourceRows: number; migratedRows: number; status: string }> = [];

  try {
    for (const table of TABLE_ORDER) {
      const exists = db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?")
        .get(table) as { name: string } | undefined;
      if (!exists) {
        report.push({ table, sourceRows: 0, migratedRows: 0, status: 'not_in_source' });
        continue;
      }

      const rows = db.prepare(`SELECT * FROM "${table}"`).all() as Record<string, unknown>[];
      let migrated = 0;
      for (let i = 0; i < rows.length; i += 200) {
        migrated += await upsertBatch(supabaseUrl, serviceKey, table, rows.slice(i, i + 200));
      }
      report.push({ table, sourceRows: rows.length, migratedRows: migrated, status: 'ok' });
    }
  } finally {
    db.close();
  }

  console.log(JSON.stringify({ ok: true, sqlitePath, tablesProcessed: report.length, report }, null, 2));
}

main().catch((err) => {
  console.error('Migration failed:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
