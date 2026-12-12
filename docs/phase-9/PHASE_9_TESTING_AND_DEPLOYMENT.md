# Phase 9 — Testing, Performance & Production Deployment

## 1. Objective

Verify Careerly across all implemented phases (1–8), optimize frontend bundle delivery, validate production server configuration, test backup/restore procedures, and deliver a reproducible deployment strategy that safely supports SQLite and persistent resume storage.

---

## 2. Complete Testing Results

### Automated Test Suite (`npm test` — `node --test --import tsx tests/**/*.test.ts`)
- **Total Suites**: 12
- **Total Tests**: **46**
- **Passed**: **46**
- **Failed**: 0 | **Cancelled**: 0 | **Skipped**: 0

| Suite | Coverage | Result |
|---|---|---|
| `aiFoundation.test.ts` | Integration status, secret protection, graceful fallbacks | **PASS (2/2)** |
| `authAndSecurity.test.ts` | Auth required, `scrypt` hashing, duplicate email, invalid login, logout invalidation, user isolation, password-confirmed deletion | **PASS (7/7)** |
| `phase21IntelligenceCore.test.ts` | Snapshot construction, skill-evidence distinctions, idempotent sync, invalidation & lazy rebuild, strict isolation, concurrency/failed-rebuild preservation, unified job matching | **PASS (6/6)** |
| `phase2Flow.test.ts` | Profile/job skill gaps, resume improvement without fabrication & export, learning roadmaps, interview prep & mock interviews, assessments & assistant | **PASS (5/5)** |
| `phase3Discovery.test.ts` | Feed import/dedupe/suspicious detection, search/recommend/compare/save, smart alerts & analytics | **PASS (3/3)** |
| `phase4Intelligence.test.ts` | Funnel (withdrawn excluded) & outcomes, role readiness/actions/roadmap evolution, goals/growth report/Assistant 2.0 | **PASS (3/3)** |
| `phase5Ecosystem.test.ts` | Voice mock interviews, portfolio privacy, learning resources/transitions/mentors, RBAC/consent/audit logs | **PASS (4/4)** |
| `phase6UnifiedIntelligence.test.ts` | Profile/resume claim vs. evidence & invalidation, repeated/failing assessments & weak topics, mock interview dimensions & aligned dashboards/outcomes/assistant | **PASS (3/3)** |
| `phase8Security.test.ts` | Security headers, malformed JSON `400`, oversized inputs & SQLi, SQLite pragmas (`WAL`, `foreign_keys`, `busy_timeout`), Bearer logout & expired session purge, Zod validation & per-user telemetry scoping, secret redaction & null-byte rejection, `429` rate limit | **PASS (8/8)** |
| `resumeAndProfile.test.ts` | File validation (format/size/empty/spoof), fresher/experienced completion logic, PDF upload/extract/replace & corrupted-replacement preservation | **PASS (5/5)** |

### Local Production Smoke Test (Compiled `server/dist` + `client/dist`)
- Executed inside an isolated temp `CAREERLY_DATA_DIR` with `NODE_ENV=production`:
  - `GET /api/health` → `200`, `x-content-type-options: nosniff`, `strict-transport-security` present, `x-powered-by` absent
  - `GET /dashboard` (SPA fallback) → `200`, serves `client/dist/index.html` containing `id="root"`
  - `GET /api/health/integrations` → `200` (secret-free status)
  - `GET /api/profile` (unauthenticated) → `401`

### Browser E2E Status
- **NOT EXECUTED / BLOCKED** in this session: the previous Phase 7 attempt to connect `chrome_devtools` MCP timed out (`context deadline exceeded`) because Chrome remote debugging was not active/approved (`chrome://inspect/#remote-debugging` → **Allow**). Earlier live Chrome E2E verification covered core Phases 1–5 workflows.

---

## 3. Performance & Bundle-Size Optimization

Implemented route-based code splitting in `client/src/App.tsx` using `React.lazy` and `<Suspense fallback={<RouteFallback />}>`:
- Auth entry routes (`LoginPage`, `RegisterPage`) remain eagerly loaded for fast initial paint.
- All 24 authenticated feature routes plus `PublicPortfolioPage` now load lazily on demand.

| Metric | Before Phase 9 | After Phase 9 | Change |
|---|---|---|---|
| Initial JS Bundle (`index-*.js`) | `585.29 kB` minified (`145.77 kB` gzip) | **`323.33 kB` minified (`98.38 kB` gzip)** | **-44.8% raw / -32.5% gzip** |
| Vite >500 kB Chunk Warning | Present | **Eliminated** | Fixed |
| Shared Editor Chunk (`CareerProfileEditor`) | Bundled into entry | `30.44 kB` (`5.29 kB` gzip) | Split out |
| Individual Page Chunks | Bundled into entry | `2.33 kB` – `17.25 kB` each | On-demand |
| CSS Bundle (`index-*.css`) | `37.04 kB` (`7.21 kB` gzip) | `37.04 kB` (`7.21 kB` gzip) | Unchanged |
| Vite Build Time | `5.99s` | **`4.84s`** | Faster |

---

## 4. Production Architecture & Hosting Strategy

### Single-Service Architecture
- **Node.js `>= 22.5.0`** (verified locally on **`v24.17.0`**) running `server/dist/index.js`.
- Express serves **both** `/api/*` and the compiled SPA from `client/dist/` on a single port (`PORT`, default `4000`).
- `client/src/api/client.ts` uses relative `/api/...` paths with `credentials: 'include'` — zero hardcoded `localhost:4000` URLs in production bundles.
- Production `app.set('trust proxy', 1)` ensures `req.ip` rate-limiting and `Secure` HTTPS cookies behave accurately behind a reverse proxy.

### Hosting Decision & Persistent-Storage Warning
Because Careerly uses **SQLite (`node:sqlite DatabaseSync`)** and **local disk resume storage (`CAREERLY_DATA_DIR/uploads`)**:
- **Do NOT deploy to ephemeral-filesystem serverless/free tiers** (e.g., Vercel Functions, Netlify Functions, Render Free Web Service without disk, Heroku Eco dynos) — restarts/redeploys will wipe user accounts, career profiles, and uploaded resumes.
- **Recommended Practical Options**:
  1. **Single VPS (Oracle Cloud Always Free ARM / Hetzner / DigitalOcean)** with Docker (`Dockerfile`) + Caddy/Nginx TLS + persistent bind mount `/data`.
  2. **Fly.io / Railway / Render Standard** with an attached **persistent volume mounted at `/data`** and `CAREERLY_DATA_DIR=/data`.

---

## 5. Production Configuration Files

- **`Dockerfile`**: Multi-stage `node:22-alpine` build compiling client + server, installing production-only server deps, mounting `VOLUME ["/data"]`, setting `NODE_ENV=production` and `CAREERLY_DATA_DIR=/data`, with `/api/health` Docker `HEALTHCHECK`.
- **`.dockerignore`**: Excludes `.env`, `.env.*`, `node_modules`, `server/data`, `backups`, `uploads`, `*.db*`, `.git`, and `docs`.
- **`package.json`**: Added `"engines": { "node": ">=22.5.0" }`, `"backup"`, and `"restore"` scripts.
- **`.gitignore`**: Added `backups` so backup snapshots are never committed.

### Required & Optional Environment Variables
| Variable | Required? | Purpose |
|---|---|---|
| `NODE_ENV` | Yes (prod) | Set to `production` to enable `Secure` cookies, HSTS, and `trust proxy`. |
| `PORT` | Optional | Listening port (default `4000`). |
| `CLIENT_ORIGIN` | Yes (prod) | Exact HTTPS origin(s), comma-separated if multiple. |
| `CAREERLY_DATA_DIR` | Yes (prod) | Persistent disk path for `careerly.db` and `uploads/` (e.g., `/data`). |
| `AI_PROVIDER` | Optional | `gemini` (default) or `groq`. |
| `AI_MODEL` | Optional | Model override for active provider. |
| `GEMINI_API_KEY` / `GROQ_API_KEY` | At least 1 | Server-side AI credentials (never exposed to client). |
| `YOUTUBE_API_KEY` | Optional | Enables dynamic YouTube learning tutorial lookup. |
| `AI_DAILY_REQUEST_LIMIT` | Optional | Daily successful-call quota cap (default `200`). |
| `AI_TIMEOUT_MS` | Optional | Per-provider request timeout in ms (default `20000`). |

---

## 6. Database Backup, Restore & Rollback

### Utility: `scripts/backup-data.mjs`
Uses SQLite `VACUUM INTO` for safe hot backups without copying partial WAL files, copies `uploads/`, writes `manifest.json`, and verifies restored databases with `PRAGMA integrity_check;`.

```bash
# Create a timestamped backup
npm run backup
# Or specify explicit paths:
node scripts/backup-data.mjs backup /data /backups

# Restore into a stopped server's data directory
node scripts/backup-data.mjs restore /backups/careerly-backup-<timestamp> /data
```

### Verified Test Result (Disposable Temp Directory)
- Created WAL-mode SQLite DB + sample PDF file → ran `backup` → ran `restore` into clean directory:
  - `backupOk: true`
  - `restoreOk: true`
  - `integrity: "ok"`
  - `rowName: "smoke"`
  - `fileOk: true`

### Deployment & Rollback Steps
1. **Build & run locally/VPS via Docker**:
   ```bash
   docker build -t careerly:latest .
   docker run -d --name careerly -p 4000:4000 --env-file .env -v careerly_data:/data careerly:latest
   ```
2. **Rollback**:
   - Stop container, restore previous image tag (`careerly:prev`), and if a database change must be reverted, run `node scripts/backup-data.mjs restore <backupDir> /data` before restarting.

---

## 7. Deployment Status

- **Live Hosting Deployment**: **Not deployed** — no external server, cloud account, or SSH credentials were provided. The repository is ready for reproducible single-container deployment using [Dockerfile](../../Dockerfile).

---

## 8. Known Limitations

1. Live cloud deployment and HTTPS browser smoke testing require a user-selected host with persistent storage (`/data`) and domain/TLS configuration.
2. Phase 7 & 9 interactive browser checks remain pending Chrome remote debugging activation.
3. Single-process SQLite, in-memory rate limiting, and in-process snapshot refresh locks remain intentional for single-node deployments.
