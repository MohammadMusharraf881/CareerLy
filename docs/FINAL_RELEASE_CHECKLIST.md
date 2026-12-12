# Careerly — Final Release Checklist (v1.0.0)

Status legend: **Verified** (evidence exists in executed tests/builds/code) | **Pending** (requires external key/host/browser approval) | **N/A**

| Area | Item | Status | Evidence / Notes |
|---|---|---|---|
| Core Functionality | Auth, registration, login, logout, account deletion | **Verified** | `authAndSecurity.test.ts` (7/7), `phase8Security.test.ts` |
| Core Functionality | Resume PDF/DOCX upload, extraction, safe replacement | **Verified** | `resumeAndProfile.test.ts` (5/5) |
| Core Functionality | Preparation, roadmaps, mock interviews, assessments | **Verified** | `phase2Flow.test.ts` (5/5), `phase5Ecosystem.test.ts` (4/4) |
| Core Functionality | Unified Career Snapshot, skill evidence, job matching | **Verified** | `phase21IntelligenceCore.test.ts` (6/6), `phase6UnifiedIntelligence.test.ts` (3/3) |
| India Job Discovery | City alias normalization (`Bengaluru`=`Bangalore`, `Gurugram`=`Gurgaon`, `Delhi NCR`) | **Verified** | `phase10IndiaJobs.test.ts` (5/5) |
| India Job Discovery | Strict separation of `Remote — India` vs. `Global / Remote` | **Verified** | `phase10IndiaJobs.test.ts` |
| India Job Discovery | Live Adzuna India / Jooble India API sync | **Pending** | Integration implemented; requires optional `ADZUNA_*` / `JOOBLE_API_KEY` in `.env` + external network |
| Company Directory | 62 curated Indian & global-in-India employers, no duplicates | **Verified** | `indiaCompaniesDirectory.ts`, `phase10IndiaJobs.test.ts` |
| Company Directory | Active hiring badge strictly backed by non-expired vacancies | **Verified** | `isActivelyHiring: openOpportunitiesCount > 0` |
| Security | Security headers, CORS allow-list, rate limits, secret redaction, Zod validation | **Verified** | `phase8Security.test.ts` (8/8), local prod smoke check |
| Security | `.env` excluded from Git, no secrets in frontend bundle | **Verified** | `git status --short`, `.gitignore` fixed for `/data` & `/server/data` |
| Database | SQLite `WAL`, `foreign_keys`, `busy_timeout = 5000`, transactions | **Verified** | `phase8Security.test.ts` |
| Backup & Restore | Hot backup (`VACUUM INTO`) + uploads restore + `integrity_check` | **Verified** | `scripts/backup-data.mjs` tested on temp WAL DB (`integrity: "ok"`) |
| Performance | Route-based `React.lazy` code splitting (no >500 kB warning) | **Verified** | `323.55 kB` initial JS (`98.45 kB` gzip), `4.74s` Vite build |
| Testing | Full automated suite (`npm test`) | **Verified** | **51 / 51 passing across 13 suites** |
| Testing | Interactive Chrome E2E for Phases 7–10 UI updates | **Pending** | Chrome DevTools remote debugging timed out (`context deadline exceeded`) |
| Documentation | Architecture, DB Schema, API Reference, Features, Demo, Interview, Release Notes, README | **Verified** | All files created under `docs/` and root `README.md` |
| GitHub Readiness | No tracked `.env`, `*.db`, `uploads/`, `backups/` | **Verified** | Checked via `git status --short` & `git check-ignore` |
| Deployment | `Dockerfile`, `.dockerignore`, persistent `/data` volume config | **Verified** | Local production smoke test passed (`200 /health`, `200 /dashboard`) |
| Deployment | Live external cloud deployment & HTTPS smoke test | **Pending** | Awaiting user-chosen VPS/host with persistent `/data` disk |
