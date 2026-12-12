# Phase 8 — Security and Reliability

## 1. Objective

Harden Careerly across authentication, session handling, authorization, API boundaries, file upload storage, AI provider reliability, SQLite integrity, secret management, and operational error handling while preserving the existing architecture (`React 19 + Vite`, `Express + TypeScript`, `node:sqlite DatabaseSync`, `scrypt` + HTTP-only sessions, Gemini/Groq providers).

---

## 2. Authentication & Session Lifecycle

- **Password hashing (`server/src/services/authService.ts`)**: `crypto.scrypt` with 16-byte random salt and 64-byte derived key, compared via `crypto.timingSafeEqual`. Plaintext passwords are never stored.
- **Registration & login validation (`server/src/routes/authRoutes.ts`)**:
  - Added `.max()` bounds (`fullName` ≤ 120, `email` ≤ 254, `password` / `confirmPassword` ≤ 128) to mitigate oversized `scrypt` DoS payloads.
  - Registration wraps `users`, `career_profiles`, and initial `sessions` inserts inside a SQLite `BEGIN IMMEDIATE ... COMMIT / ROLLBACK` transaction to prevent partial accounts.
  - Account deletion deletes the authoritative DB row (cascading dependent records) *before* removing the user's upload directory with strict path containment verification.
- **Session lifecycle (`server/src/middleware/authMiddleware.ts`)**:
  - Tokens are 32 random bytes (`hex`), stored server-side solely as SHA-256 hashes (`sessions.token_hash`).
  - Shared `getSessionCookieOptions()` enforces `httpOnly: true`, `sameSite: 'lax'`, `secure: process.env.NODE_ENV === 'production'`, `path: '/'` consistently across cookie set, cookie clear, and `requireAuth` expiry clearing.
  - `POST /api/auth/logout` extracts tokens via `extractSessionToken(req)` so **both** HTTP-only cookie and `Authorization: Bearer` sessions are revoked server-side.
  - Expired sessions are rejected with `401` and purged from the `sessions` table.

---

## 3. Authorization & RBAC Verification

- Verified `requireAuth` middleware protects all 13 feature routers (`assessment`, `dashboard`, `discovery`, `ecosystem`, `intelligence`, `interview`, `job`, `prep`, `profile`, `resume`, `resume-improvement`, `roadmap`) plus `/api/auth/me`, `/api/auth/account`, and `/api/health/usage`.
- Intentionally public endpoints remain strictly scoped: `/api/health`, `/api/health/integrations`, `/api/auth/register`, `/api/auth/login`, `/api/auth/logout`, and `/api/ecosystem/portfolio/public/:slug` (returns only `is_public = 1` selected sections).
- Confirmed zero routes accept `req.body.userId`, `req.params.userId`, or `req.query.userId` for authorization. Ownership is always derived from `req.user!.id`.
- **Telemetry scoping fix**: `getApiUsageSummary(userId)` in `server/src/services/aiProviderService.ts` previously aggregated `todayByFeature` across all users; it now scopes feature counts to `WHERE user_id = ?` when `userId` is passed.
- Existing RBAC and explicit candidate/student consent rules for institutions, employers, and mentoring sessions remain verified by `phase5Ecosystem.test.ts` and `phase21IntelligenceCore.test.ts`.

---

## 4. API Security Measures

- **HTTP Security Headers (`server/src/app.ts`)**:
  - Disabled `X-Powered-By`.
  - Added `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(self), geolocation=()`, `Cross-Origin-Opener-Policy: same-origin`, and `Strict-Transport-Security` when `NODE_ENV === 'production'`.
- **CORS Allow-List**: Supports comma-separated `CLIENT_ORIGIN` values, trims whitespace, and never reflects arbitrary origins.
- **Rate Limiting (`server/src/middleware/rateLimit.ts`)**:
  - Dependency-free fixed-window in-memory limiter returning `429` with `Retry-After`.
  - Applied to `/api/auth/register` & `/api/auth/login` (40 requests / 15 min) and `/api/resume/upload` (25 uploads / 15 min).
- **Input Validation**:
  - Added Zod validation schemas to `PUT /api/ecosystem/portfolio`, `PATCH /api/ecosystem/mentors/sessions/:id`, and `PUT /api/ecosystem/settings`.
  - Confirmed SQL queries use parameterized `?` placeholders (no unsafe dynamic SQL string interpolation).
- **Safe Error Handling**:
  - Global Express error handler handles malformed JSON (`400: Invalid JSON request body.`), oversized payloads (`413`), and masks raw `5xx` messages (`Internal server error`) so stack traces, SQLite errors, and internal paths never leak to clients.

---

## 5. Resume & File Upload Security

- **Validation (`server/src/services/fileValidation.ts`)**:
  - Rejects filenames containing null bytes (`\0`) and strips directory segments via `path.basename()`.
  - Validates extension (`.pdf`, `.docx`), 5 MB size cap, empty files, PDF `%PDF-` header magic bytes, and DOCX ZIP signature (`PK\x03\x04`) + `word/document.xml` entry.
- **Storage & Atomic Replacement (`server/src/services/resumeService.ts`)**:
  - Added `resolveContainedPath()` to guarantee every written/deleted path stays strictly inside the user's upload directory under `uploads/`.
  - `uploadAndProcessResume()` writes the new file, runs extraction (cleaning up on failure), commits the DB replacement inside `BEGIN IMMEDIATE ... COMMIT / ROLLBACK`, and removes old files **only after** commit succeeds.
  - `removeActiveResume()` deletes DB rows before unlinking contained files on disk.

---

## 6. AI Provider Security & Reliability (`server/src/services/aiProviderService.ts`)

- API keys (`GEMINI_API_KEY`, `GROQ_API_KEY`, `YOUTUBE_API_KEY`) stay strictly server-side and are never returned in API responses.
- Exported `redactSecrets()` and added regex scrubbing for recognizable provider key formats (`AIza...`, `gsk_...`) in addition to exact configured key values.
- Fixed dangling `setTimeout` timer handle in Gemini timeout racing by clearing the timer in `.finally()`.
- Daily usage quota (`getTodayUsageCount()`) counts only `success = 1` calls so failed/rate-limited fallback attempts do not consume successful-call quota.
- Improved error classification in `generateStructuredAiJson()` (`RATE_LIMITED`, `INVALID_JSON`, `PROVIDER_ERROR`) instead of collapsing all failures into `INVALID_JSON`.
- Untrusted resume/job text continues to pass through `sanitizeUntrustedText()` before prompt insertion.

---

## 7. Database Integrity & Operational Reliability

- **SQLite Pragmas (`server/src/db/database.ts`)**:
  - `PRAGMA foreign_keys = ON;`
  - `PRAGMA busy_timeout = 5000;` (added in Phase 8 to tolerate concurrent writes cleanly)
  - `PRAGMA journal_mode = WAL;` (file-based databases)
- **Graceful Shutdown & Process Handlers (`server/src/index.ts`)**:
  - Added `SIGINT`/`SIGTERM` graceful shutdown closing the HTTP server and calling `closeDb()`.
  - Added `unhandledRejection` and `uncaughtException` handlers logging only safe error names without dumping secrets or request payloads.
- **Single-Process SQLite Limitation**:
  - `node:sqlite` (`DatabaseSync`), the in-memory `createRateLimiter()`, and the in-process Career Snapshot refresh lock operate safely within a **single Node.js server process**. Horizontal scaling across multiple processes/containers requires migrating the database, rate-limit store, and snapshot lock to shared infrastructure (e.g., PostgreSQL + Redis).

---

## 8. Environment & Secret Management

- `.gitignore` excludes `.env`, `.env.*`, `data`, `uploads`, `*.db`, `*.db-shm`, `*.db-wal`, while preserving `.env.example`.
- `.env.example` contains empty placeholders only.
- Existing `.env` file was neither modified nor read/exposed.

---

## 9. Production Security Checklist

- [ ] Set `NODE_ENV=production` so `Secure` session cookies and HSTS (`Strict-Transport-Security`) are enforced behind HTTPS.
- [ ] Configure `CLIENT_ORIGIN` to the exact production HTTPS origin(s) (comma-separated if multiple).
- [ ] Store `GEMINI_API_KEY` / `GROQ_API_KEY` / optional `YOUTUBE_API_KEY` in host environment secrets, never in source control.
- [ ] Run automated backups for `data/careerly.db` and `data/uploads/`.
- [ ] Place a reverse proxy (Nginx/Caddy/Cloudflare) in front of the single Node.js instance for TLS termination and edge DDoS/rate limiting.
- [ ] Monitor `api_usage_logs` and daily quota (`AI_DAILY_REQUEST_LIMIT`) to prevent free-tier exhaustion.

---

## 10. Verification Results

Executed after final edits (`npm --prefix server run build && npm test`, plus `npm --prefix client run build` on unchanged client):

| Check | Result |
|---|---|
| Client Production Build (`tsc -b && vite build`) | **PASS** — 1640 modules transformed in 5.99s (`dist/assets/index-CjfWchLy.js` 585.29 kB) |
| Server TypeScript Build (`tsc`) | **PASS** — 0 errors |
| Full Backend Test Suite (`12 suites`) | **PASS** — **46 / 46 tests passing** (0 failed, 0 skipped, 0 cancelled) |
| New Security Suite (`server/tests/phase8Security.test.ts`) | **PASS** — 8 / 8 tests covering security headers, malformed JSON `400`, oversized inputs, SQLi safety, SQLite pragmas (`WAL`, `foreign_keys`, `busy_timeout`), Bearer logout & expired session revocation, ecosystem Zod validation & per-user telemetry scoping, secret redaction & null-byte filename rejection, and `429` rate limiting. |

*Regression caught & fixed during testing*: `phase5Ecosystem.test.ts` caught mismatched field names in the newly added Zod schemas for `PUT /api/ecosystem/settings` and `PATCH /api/ecosystem/mentors/sessions/:id`; both schemas were corrected to match `ecosystemNetworkService.ts` and all 46/46 tests now pass.

---

## 11. Known Limitations & Future Improvements

1. In-memory rate limiting resets on server restart and applies per process (use Redis for multi-instance production).
2. `loginUser()` returns immediately when an email is unknown instead of performing a dummy `scrypt` comparison (minor timing side-channel; mitigated partially by auth rate limiting).
3. SQLite `DatabaseSync` is best suited for single-node deployments; high-write multi-region deployments should adopt PostgreSQL.
