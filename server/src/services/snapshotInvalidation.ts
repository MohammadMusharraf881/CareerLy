import { getAsyncDb } from '../db/dbAdapter.js';

/**
 * Leaf helper to mark a user's cached career snapshot stale whenever
 * an authoritative domain record changes, without creating circular imports.
 */
export async function invalidateCareerSnapshotAsync(
  userId: string,
  reason = 'domain_updated'
): Promise<void> {
  try {
    const db = getAsyncDb();
    const now = new Date().toISOString();
    await db.run(
      `INSERT INTO career_snapshots (user_id, snapshot_json, version, is_stale, stale_reason, generated_at, last_error, updated_at)
       VALUES (?, '{}', 0, 1, ?, '', '', ?)
       ON CONFLICT(user_id) DO UPDATE SET
         is_stale = 1,
         stale_reason = excluded.stale_reason,
         updated_at = excluded.updated_at`,
      userId,
      reason,
      now
    );
  } catch {
    // Non-fatal if DB is closed during test teardown or user does not exist yet
  }
}

export function invalidateCareerSnapshot(userId: string, reason = 'domain_updated'): void {
  void invalidateCareerSnapshotAsync(userId, reason);
}
