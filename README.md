# Careerly

**Careerly** is an AI-powered, India-first career development, skill intelligence, and job application management platform built for college students, fresh graduates, working professionals, and career switchers.

## Problem & Solution
Indian job seekers often juggle unstructured resumes, global job boards that miss city-level Indian roles, and disconnected interview/assessment prep. Careerly transforms a resume into a provenance-backed **Career Profile & Career Snapshot**, connects it to **India-focused job discovery** and a **62-employer India company directory**, identifies real skill gaps, and guides resume tailoring, learning roadmaps, dynamic assessments, mock interviews, and application analytics in one unified workspace.

## Complete Feature Set (Phases 1–10)
- **Phase 1 — Career Foundation**: `scrypt` auth, HTTP-only sessions, PDF/DOCX upload & extraction, editable career profile, stage-aware completeness.
- **Phase 2 — Career Preparation**: Resume Improvement Studio, learning roadmaps, interview prep, conversational mock interviews, dynamic assessments, Career Companion.
- **Phase 3 — Intelligent Job Discovery**: Multi-filter search, recommendations, comparison, alerts, discovery analytics.
- **Phase 4 — Career Intelligence**: Comprehensive career analytics, application funnel, outcome analysis, role readiness, next-best-action engine, goals & growth reports.
- **Phase 5 — Ecosystem**: Voice-enabled mock interviews (STT/TTS + speech clarity tips), shareable portfolio (`/p/:slug`), learning resources, transition planner, mentor pilot, college placement cell, employer pilot with candidate consent & audit logs.
- **Phase 6 — Unified Career Intelligence Integration**: Provenance-backed `skill_evidence`, rebuildable `career_snapshots` cache, unified `jobMatchingCore`, assessment/interview/outcome feedback loop. ([docs](docs/phase-6/PHASE_6_UNIFIED_CAREER_INTELLIGENCE.md))
- **Phase 7 — Complete User Experience**: Collapsible 5-group navigation, `ConfirmModal`, `StateBanner`, `PageHeader`, `:focus-visible` accessibility, dynamic dashboard setup milestones. ([docs](docs/phase-7/PHASE_7_COMPLETE_USER_EXPERIENCE.md))
- **Phase 8 — Security and Reliability**: Security headers, CORS allow-list, auth/upload rate limits, Bearer + cookie logout revocation, transactional registration & resume replacement with path containment, Zod validation, secret redaction, SQLite `busy_timeout`, graceful shutdown. ([docs](docs/phase-8/PHASE_8_SECURITY_AND_RELIABILITY.md))
- **Phase 9 — Testing, Performance & Deployment**: Route-based `React.lazy` code splitting (`585.29 kB` → `323.55 kB` initial JS, zero chunk warnings), production `trust proxy`, verified SQLite hot backup/restore (`scripts/backup-data.mjs`), multi-stage `Dockerfile`. ([docs](docs/phase-9/PHASE_9_TESTING_AND_DEPLOYMENT.md))
- **Phase 10 — India Job Market Correction & Final Release**: India city alias normalization (`Bengaluru`/`Bangalore`, `Gurugram`/`Gurgaon`, `Delhi NCR`, `Remote — India`, `Hybrid — India`, `Pan-India`), optional **Adzuna India** & **Jooble India** APIs, curated 62-employer **India Company Directory** strictly separated from verified active vacancies, and complete release docs.

## Technology Stack
- **Frontend**: React 19, TypeScript, Vite 6, Tailwind CSS 4, React Router 7, Lucide Icons
- **Backend**: Node.js (`>= 22.5.0`), Express 4, TypeScript (ESM), Zod, Multer, `pdf-parse`, `mammoth`
- **Database**: SQLite via built-in `node:sqlite` (`DatabaseSync`, WAL mode, `foreign_keys = ON`, `busy_timeout = 5000`)
- **AI Providers**: Google Gemini (`@google/genai`) & Groq (`groq-sdk`) with fallback, quotas, and telemetry

## Documentation Index
- [System Architecture & Mermaid Diagrams](docs/architecture/CAREERLY_SYSTEM_ARCHITECTURE.md)
- [Database Schema & ER Diagram](docs/architecture/CAREERLY_DATABASE_SCHEMA.md)
- [REST API Reference](docs/API_REFERENCE.md)
- [Features Guide](docs/FEATURES.md)
- [API Key Setup Guide](docs/API_SETUP.md)
- [Release Notes (v1.0.0)](docs/RELEASE_NOTES.md)
- [Live Demo Walkthrough](docs/DEMO_WALKTHROUGH.md)
- [Interview Preparation Guide](docs/INTERVIEW_PREPARATION.md)
- [Final Release Checklist](docs/FINAL_RELEASE_CHECKLIST.md)

## Quick Setup (Local Development)

1. **Prerequisites**: Node.js `>= 22.5.0`.
2. **Install dependencies**:
   ```bash
   npm install && npm --prefix server install && npm --prefix client install
   ```
3. **Configure environment** (copy `.env.example` → `.env`, never commit `.env`):
   - **AI (at least one required for live AI features)**: `GEMINI_API_KEY` or `GROQ_API_KEY`
   - **Optional India Job APIs**: `ADZUNA_APP_ID` + `ADZUNA_APP_KEY`, `JOOBLE_API_KEY`
   - **Optional Tutorials**: `YOUTUBE_API_KEY`
4. **Run in development**:
   ```bash
   npm run dev
   ```
5. **Build & test**:
   ```bash
   npm run build
   npm test
   ```

## Production Deployment & Backup

SQLite and uploaded resumes require **persistent disk storage** (`CAREERLY_DATA_DIR`). Do **not** deploy to ephemeral serverless filesystems.

```bash
# Docker (single-service Express + static client/dist)
docker build -t careerly:latest .
docker run -d --name careerly -p 4000:4000 --env-file .env -v careerly_data:/data careerly:latest

# Hot backup & restore (SQLite VACUUM INTO + uploads/)
npm run backup
node scripts/backup-data.mjs restore <backupDir> <targetDataDir>
```

## Known Limitations
- City-level live India job feeds require optional free-tier `ADZUNA_APP_ID`/`ADZUNA_APP_KEY` or `JOOBLE_API_KEY` credentials (without them, Remotive/Arbeitnow feeds and official career-page import still work, and unverified city searches show honest alternatives).
- Single-process SQLite (`DatabaseSync`), in-memory rate limiting, and in-process snapshot locks are scoped for single-node deployments; horizontal scaling requires PostgreSQL + Redis.
- Interactive Chrome E2E checks for Phase 7–10 UI updates remain pending Chrome remote debugging approval.
