# Careerly — Deployment & Migration Audit

## 1. Existing Repository Architecture

- **Frontend**: `client/` — React 19, TypeScript, Vite 6, Tailwind CSS 4, React Router 7. Route-based code splitting (`React.lazy` + `Suspense`), initial JS bundle `323.55 kB` (`98.45 kB` gzip). Uses relative `/api/*` paths with `credentials: 'include'`.
- **Backend**: `server/` — Node.js (`>= 22.5.0`, tested locally on `v24.17.0`), Express 4, TypeScript (ESM), Zod, Multer, `pdf-parse`, `pdfjs-dist`, `mammoth`.
- **Database**: Embedded SQLite via built-in `node:sqlite` (`DatabaseSync`) in `server/src/db/database.ts`. 41 tables with `PRAGMA foreign_keys = ON`, `PRAGMA busy_timeout = 5000`, `PRAGMA journal_mode = WAL`.
- **Authentication**: Custom `scrypt` password hashing (16-byte salt, 64-byte key, `crypto.timingSafeEqual`) + SHA-256 hashed server-side sessions in `sessions` table delivered via `HttpOnly` cookie (`careerly_session`) and optional Bearer token.
- **File Storage**: Local filesystem under `CAREERLY_DATA_DIR/uploads/<userId>/` managed by `server/src/services/resumeService.ts` and `authService.ts` (account deletion).
- **AI Layer**: `server/src/services/aiProviderService.ts` orchestrating Gemini (`@google/genai`) and Groq (`groq-sdk`) with fallback, Zod JSON validation, timeout cleanup, secret redaction, daily quotas, and `api_usage_logs`.
- **Job Discovery**: `server/src/services/jobDiscoveryService.ts`, `indiaLocations.ts`, `indiaCompaniesDirectory.ts`, `discoveryIntelligenceService.ts`, `discoveryRoutes.ts`. Currently syncs Remotive + Arbeitnow (international-heavy) plus optional Adzuna/Jooble keys.
- **Automated Tests**: 13 `node:test` suites / 51 passing tests.

## 2. Database Table Inventory (41 Tables)

- **Auth & Core**: `users`, `sessions`, `resumes`, `resume_extractions`, `career_profiles`
- **Jobs & Discovery**: `target_jobs`, `discovered_jobs`, `companies`, `job_preferences`, `job_alerts`, `job_alert_notifications`, `job_activity_log`, `application_status_history`, `application_outcomes`
- **Preparation & AI**: `resume_versions`, `learning_roadmaps`, `interview_questions`, `interview_practice_history`, `mock_interviews`, `assessment_attempts`, `bookmarked_assessment_questions`, `assistant_messages`
- **Intelligence**: `skill_evidence`, `career_snapshots`, `next_best_actions_state`, `career_goals`, `analytics_preferences`
- **Ecosystem & Telemetry**: `career_portfolios`, `learning_resource_progress`, `mentors`, `mentoring_sessions`, `institutions`, `institution_memberships`, `institution_opportunities`, `employers`, `employer_jobs`, `employer_applications`, `transition_plans`, `user_ecosystem_settings`, `ecosystem_audit_logs`, `api_usage_logs`

All user-owned records cascade on `DELETE FROM users` (`ON DELETE CASCADE`) and are authorized server-side using `req.user!.id`.

## 3. SQLite → Supabase PostgreSQL Migration Risks

1. **Synchronous vs. Asynchronous API**: `node:sqlite` (`DatabaseSync`) is synchronous (116 `getDb()` call sites across services), whereas PostgreSQL drivers (`pg` / `@supabase/supabase-js`) are asynchronous. Migrating every service call site to `async/await` is a staged refactoring; Phase 10+ deployment supplies the complete **PostgreSQL DDL migration** (`supabase/migrations/0001_initial_schema.sql`), **idempotent SQLite → PostgreSQL data import script** (`scripts/migrate-sqlite-to-postgres.ts`), and **storage abstraction** (`storageService.ts`) without breaking the existing 51/51 local test suites.
2. **SQLite-specific syntax**: `PRAGMA`, `BEGIN IMMEDIATE`, `INSERT OR IGNORE`, `datetime('now')` / ISO string comparisons, `INTEGER` booleans (`0`/`1`), `REAL` numeric scores.
3. **Serverless Connection Pooling**: Vercel Node.js functions scale horizontally and must use Supabase **Transaction Pooler (port 6543)** with prepared statements disabled (`prepare: false` / simple query mode) or Supabase HTTPS REST API (`@supabase/supabase-js`).

## 4. Local Filesystem → Vercel Serverless Blockers

1. **Persistent Disk**: Vercel serverless functions have an **ephemeral `/tmp` filesystem**. Local `CAREERLY_DATA_DIR/uploads` cannot persist user resumes across invocations; resumes must move to private **Supabase Storage** bucket `careerly-resumes` with signed URLs.
2. **In-Memory Rate Limiter & Snapshot Lock**: `rateLimit.ts` and `careerSnapshotService.ts` locks work per-instance in serverless mode (acceptable for single-user/low-traffic Hobby demos; durable global limits require Redis or Postgres counters).
3. **Payload & Timeout Limits**: Vercel Hobby caps request body size (~4.5 MB) and function execution time (default 10s–60s depending on plan/runtime). Resumes over ~4 MB should prefer direct signed uploads to Supabase Storage.
4. **No `app.listen()` in Serverless**: `api/index.ts` exports the Express `app` directly as a Vercel Node.js handler instead of calling `app.listen()`.
5. **Same-Origin Advantage**: Hosting both the React SPA and `/api/*` on the **same Vercel domain** keeps `careerly_session` cookies **first-party** (`HttpOnly`, `SameSite=Lax`, `Secure`), eliminating cross-site third-party cookie blocking!

## 5. India Job Discovery Audit

- Previously lacked key-free Indian job feeds (**Youth4work**, **Greenhouse** & **Lever** verified public India boards) and key-free India-eligible remote feeds (**Himalayas** `country=IN`).
- Previous default UI location was blank (`All`), showing global Remotive/Arbeitnow roles first.
- External search shortcuts for **LinkedIn**, **Naukri**, **Indeed India**, and **Unstop** were missing (no scraping permitted).
