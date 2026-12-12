# Careerly — Engineering Interview Preparation Guide

This guide helps you explain Careerly's real implementation clearly and honestly in technical interviews.

---

### 1. System Architecture & Monolith Choice
- **Simple**: Careerly is a single full-stack app: React frontend, Node.js/Express backend, and SQLite database.
- **Technical**: Modular monolith using React 19 + Vite (code-split SPA), Express 4 REST API (`route → middleware → service → SQLite`), and `node:sqlite` (`DatabaseSync`).
- **Interview answer**: "I kept Careerly as a modular monolith because it simplifies transactional consistency, local development, and single-container deployment while keeping clear service boundaries (`authService`, `jobDiscoveryService`, `careerSnapshotService`, `aiProviderService`)."
- **Follow-up**: *When would you split it into microservices?* — When independent scaling of heavy AI workloads, distributed job-feed ingestion, or multi-region PostgreSQL persistence justifies the operational overhead.

### 2. Authentication & Session Security
- **Simple**: Passwords are scrambled safely before saving, and login uses protected server-side sessions instead of storing tokens in `localStorage`.
- **Technical**: `crypto.scrypt` (16-byte random salt, 64-byte key, `crypto.timingSafeEqual`). Session tokens are 32 random bytes stored only as SHA-256 hashes in `sessions.token_hash`, delivered in `HttpOnly`, `SameSite=Lax`, production `Secure` cookies. Logout deletes the DB row for both cookie and Bearer tokens.
- **Follow-up**: *Why hash session tokens too?* — So a read-only database leak cannot immediately hijack active user sessions.

### 3. SQLite, WAL & Transactions
- **Simple**: SQLite stores everything in one reliable file with safety rules so partial updates don't corrupt data.
- **Technical**: Enabled `PRAGMA foreign_keys = ON`, `PRAGMA busy_timeout = 5000`, and `PRAGMA journal_mode = WAL`. Registration (`users` + `career_profiles` + `sessions`) and resume replacement (`resumes` + `resume_extractions`) execute inside `BEGIN IMMEDIATE ... COMMIT / ROLLBACK` transactions. Backups use `VACUUM INTO`.
- **Follow-up**: *What's SQLite's main limitation in production?* — Single-writer / single-node file storage; horizontal scaling across multiple containers requires PostgreSQL + Redis.

### 4. AI Provider Layer & Hallucination Safeguards
- **Simple**: One central backend file talks to Gemini and Groq, validates outputs, limits daily usage, and hides keys from the browser.
- **Technical**: `aiProviderService.ts` wraps untrusted resume/JD text via `sanitizeUntrustedText()`, enforces `AI_DAILY_REQUEST_LIMIT` on `success = 1` calls only, cleans up Gemini timeout timers in `.finally()`, validates JSON via Zod schemas, scrubs API key patterns in `redactSecrets()`, and falls back from primary to secondary provider on failure.
- **Follow-up**: *How do you prevent AI from fabricating resume skills?* — Prompts restrict recommendations to existing profile evidence, and Zod schemas validate structured outputs before persistence.

### 5. Career Intelligence: Skill Evidence & Career Snapshot
- **Simple**: Careerly separates "I wrote Python on my resume" from "I passed a Python test."
- **Technical**: `skill_evidence` enforces `UNIQUE(user_id, normalized_skill, evidence_type, source_module, source_record_id)` so syncs are idempotent. `career_snapshots` is a rebuildable derived cache invalidated on domain writes (`is_stale = 1`). On rebuild failure, the last valid snapshot is preserved and stays marked stale rather than pretending it is fresh.
- **Follow-up**: *Why keep `career_snapshots` separate from domain tables?* — Authoritative domain tables remain the single source of truth; the snapshot cache eliminates redundant aggregation on dashboard reads.

### 6. India Job Discovery & Company Directory Separation
- **Simple**: Searching "Bangalore" matches "Bengaluru", excludes global/unrelated cities, and famous companies are only marked "hiring" if we actually have verified open roles.
- **Technical**: `indiaLocations.ts` normalizes 15 major Indian hubs, expands `Delhi NCR`, separates `Remote — India` from `Global / Remote`, and drives optional Adzuna India / Jooble India API integrations. `indiaCompaniesDirectory.ts` holds 62 curated employers merged by `normalizeCompanyKey()` — `isActivelyHiring` is strictly `openOpportunitiesCount > 0`.
- **Follow-up**: *Why return an empty state with alternatives instead of showing worldwide jobs?* — Showing unrelated international jobs breaks user trust and wastes candidate time; explicit alternatives (`Remote — India`, `All India`, nearby hubs) stay honest.

### 7. Frontend Code Splitting & Accessibility
- **Simple**: Pages load only when visited so the app opens faster, and dialogs/controls work with a keyboard.
- **Technical**: `React.lazy` + `Suspense` reduced the initial JS bundle from `585.29 kB` to `323.55 kB` (-44.8%), eliminating Vite's chunk-size warning. Added `ConfirmModal` (`role="dialog"`, Escape handler), `StateBanner`, `:focus-visible` outlines, skip link, and semantic `<button aria-pressed>` controls.

### 8. Security & DevOps
- Security headers (`nosniff`, `DENY`, `Referrer-Policy`, `COOP`, production `HSTS`), comma-separated CORS allow-list, fixed-window rate limiter (`429` + `Retry-After`), path-traversal containment (`resolveContainedPath()`), multi-stage `Dockerfile` (`node:22-alpine`) with persistent `VOLUME ["/data"]`, and `/api/health` checks.
