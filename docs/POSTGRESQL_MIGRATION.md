# Careerly — SQLite to PostgreSQL Migration Guide

## 1. Current State & Strategy
- **Local Dev & Automated Tests**: Run on embedded SQLite (`node:sqlite` `DatabaseSync`, 41 tables, 56+ passing tests). Zero external DB required to develop or run tests.
- **Cloud Schema & Data Migration**: Complete idempotent PostgreSQL DDL is ready in [`supabase/migrations/0001_initial_schema.sql`](../supabase/migrations/0001_initial_schema.sql), and read-only-source migration CLI is ready in [`scripts/migrate-sqlite-to-postgres.ts`](../scripts/migrate-sqlite-to-postgres.ts).

## 2. SQLite vs. PostgreSQL Adaptations
- `REAL` → `DOUBLE PRECISION`
- `PRAGMA` statements removed in PostgreSQL DDL (foreign keys are enforced by default)
- `UNIQUE` constraints and indexes preserved across all 41 tables (`sessions`, `resumes`, `resume_extractions`, `skill_evidence`, `career_snapshots`, etc.)
- `ON DELETE CASCADE` preserved on user-owned records
- Custom `scrypt` password hashes (`salt:hex`) and SHA-256 `sessions.token_hash` values are **100% compatible** without rehashing or replacing custom auth with Supabase Auth.

## 3. Running the Migration Safely
1. Execute `supabase/migrations/0001_initial_schema.sql` in Supabase SQL Editor.
2. Back up local data first: `npm run backup`.
3. Run:
   ```bash
   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node --import tsx scripts/migrate-sqlite-to-postgres.ts
   ```
4. Inspect the JSON report verifying `sourceRows === migratedRows` for every table.
5. Original `server/data/careerly.db` is **never modified or deleted**.
