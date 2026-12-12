# Careerly — System Architecture

## 1. High-Level Overview

Careerly is a modular monolithic full-stack web application built for the Indian job market.

- **Frontend**: React 19 + TypeScript + Vite 6 + Tailwind CSS 4 + React Router 7 (route-based code splitting with `React.lazy` + `Suspense`).
- **Backend**: Node.js (`>= 22.5.0`) + Express 4 + TypeScript (ESM).
- **Database**: Embedded SQLite via built-in `node:sqlite` (`DatabaseSync`) with `PRAGMA foreign_keys = ON`, `PRAGMA busy_timeout = 5000`, and `PRAGMA journal_mode = WAL` (file DBs).
- **Authentication**: Custom `scrypt` password hashing (16-byte random salt, 64-byte key, `timingSafeEqual`) with SHA-256 hashed server-side sessions and HTTP-only cookies (plus Bearer token support).
- **AI Layer**: Centralized `aiProviderService.ts` orchestrating Google Gemini (`@google/genai`) and Groq (`groq-sdk`) with structured Zod validation, secret redaction, timeout cleanup, daily quotas, and usage telemetry (`api_usage_logs`).
- **Job Discovery**: India-first normalization (`indiaLocations.ts`), optional Adzuna India & Jooble India APIs, public Remotive/Arbeitnow feeds, and curated 62-employer India directory (`indiaCompaniesDirectory.ts`).

---

## 2. Overall System Architecture

```mermaid
flowchart TB
    User["User Browser (Desktop / Mobile)"]
    SPA["React 19 + Vite SPA\n(Code-split Routes, AuthContext, ToastContext)"]
    Express["Express 4 API Server\n(Security Headers, CORS, Rate Limit, Cookie Parser)"]
    AuthMW["authMiddleware.ts\n(requireAuth / SHA-256 Session Lookup)"]
    Routes["Express Routers (13 Feature Routers)"]
    Services["Domain Services\n(Auth, Profile, Resume, Jobs, India Discovery,\nAI Provider, Intelligence, Ecosystem)"]
    DB[("SQLite (node:sqlite DatabaseSync)\ncareerly.db + WAL")]
    Files[("Private Disk Storage\nCAREERLY_DATA_DIR/uploads/<userId>")]
    AI["Gemini / Groq AI APIs\n(Server-side only)"]
    JobsAPI["Job APIs\n(Adzuna India, Jooble India, Remotive, Arbeitnow)"]

    User --> SPA
    SPA -->|"/api/* (credentials: include)"| Express
    Express --> AuthMW --> Routes --> Services
    Services --> DB
    Services --> Files
    Services --> AI
    Services --> JobsAPI
```

---

## 3. Repository Structure

```text
CareerLy/
├── client/                     # React 19 + Vite SPA
│   ├── src/api/client.ts       # Typed fetch wrapper (relative /api/*)
│   ├── src/components/         # AppLayout, CareerProfileEditor, ui/*
│   ├── src/context/            # AuthContext, ToastContext
│   ├── src/pages/              # Lazy-loaded feature pages
│   └── src/types/index.ts      # Shared frontend interfaces
├── server/                     # Express + TypeScript API
│   ├── src/config/env.ts       # Centralized env loader & integration status
│   ├── src/data/               # assessmentBank.ts, indiaCompaniesDirectory.ts
│   ├── src/db/database.ts      # SQLite init, pragmas, schema (41 tables)
│   ├── src/middleware/         # authMiddleware.ts, rateLimit.ts
│   ├── src/routes/             # 13 REST routers
│   ├── src/services/           # Business logic & external integrations
│   └── tests/                  # 13 node:test suites (51 tests)
├── scripts/backup-data.mjs     # SQLite VACUUM INTO backup & restore CLI
├── Dockerfile                  # Multi-stage node:22-alpine single-service image
└── docs/                       # Phase 1–10, architecture, API, demo, interview docs
```

---

## 4. Authentication & Session Lifecycle

```mermaid
sequenceDiagram
    participant C as Client SPA
    participant R as authRoutes.ts
    participant S as authService.ts
    participant DB as SQLite (users, sessions)

    C->>R: POST /api/auth/register or /login
    R->>R: authRateLimiter + Zod validation
    R->>S: registerUser() / loginUser()
    S->>S: scrypt hash / timingSafeEqual verify
    S->>DB: BEGIN IMMEDIATE -> insert user/profile/session -> COMMIT
    S-->>R: { user, token, expiresAt }
    R-->>C: Set-Cookie: careerly_session (HttpOnly, SameSite=Lax, Secure in prod)

    C->>R: GET /api/dashboard (Cookie sent automatically)
    R->>DB: Lookup SHA-256(token) in sessions JOIN users
    DB-->>R: User row (if not expired)
    R-->>C: 200 JSON (or 401 + clearCookie if expired/invalid)

    C->>R: POST /api/auth/logout
    R->>DB: DELETE FROM sessions WHERE token_hash = ?
    R-->>C: clearCookie + { ok: true }
```

---

## 5. AI Provider & Structured Output Flow

```mermaid
flowchart LR
    Feature["Feature Service\n(Assessment, Mock Interview,\nResume Studio, Assistant)"]
    Sanitize["sanitizeUntrustedText()\n(Wrap & strip prompt tags)"]
    Quota["Check Daily Quota\n(api_usage_logs WHERE success=1)"]
    Order["Provider Order\n(AI_PROVIDER primary -> fallback)"]
    Call["callSingleProvider()\n(Gemini timeout cleanup / Groq SDK)"]
    Validate["JSON.parse + Zod schema.parse()"]
    Log["logUsage() + redactSecrets()"]

    Feature --> Sanitize --> Quota --> Order --> Call --> Validate
    Call -->|Error / Rate Limit| Log --> Order
    Validate --> Log
```

---

## 6. Career Intelligence & Snapshot Flow

```mermaid
flowchart LR
    Sources["Authoritative Domain Tables\n(profile, resumes, assessments,\nmock interviews, roadmaps, target_jobs)"]
    Inv["snapshotInvalidation.ts\n(marks career_snapshots.is_stale = 1)"]
    Sync["skillEvidenceService.ts\n(idempotent upsert into skill_evidence)"]
    Snap["careerSnapshotService.ts\n(deterministic rebuild, preserves last valid on error)"]
    Match["jobMatchingCore.ts\n(shared scoring engine)"]
    UI["Dashboard, Profile, Jobs, Readiness,\nAssessments, Roadmaps, Assistant"]

    Sources --> Inv --> Snap
    Sources --> Sync --> Snap
    Snap --> Match --> UI
    Snap --> UI
```

---

## 7. India-First Job Discovery & Application Flow

```mermaid
flowchart TB
    Query["User Search (e.g., Bengaluru / Bangalore / Delhi NCR)"]
    Norm["indiaLocations.ts\n(normalizeLocationQuery + alias map)"]
    Sync["syncPublicJobFeeds()\n(Adzuna India, Jooble India, Remotive, Arbeitnow)"]
    Dedupe["normalizeAndUpsertJob()\n(dedupe by source+extId or title+company)"]
    Filter["matchesIndianLocationFilter()\n(excludes unrelated global/city jobs)"]
    Dir["indiaCompaniesDirectory.ts\n(62 curated employers — separate from active hiring)"]
    Tracker["target_jobs + application_status_history\n(invalidates Career Snapshot)"]

    Query --> Norm --> Filter
    Sync --> Dedupe --> Filter
    Dir -->|"Official Careers or /discover?company="| Query
    Filter --> Tracker
```

---

## 8. Deployment Architecture

Careerly runs as a single Node.js container (`Dockerfile`, `node:22-alpine`) serving both `/api/*` and `client/dist/` static assets. Persistent disk storage is mounted at `/data` (`CAREERLY_DATA_DIR=/data`) for `careerly.db` (WAL) and `uploads/`. Ephemeral serverless filesystems are **not** compatible with SQLite + local resume uploads.
