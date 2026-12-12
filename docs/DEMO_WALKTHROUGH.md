# Careerly — Live Demonstration Walkthrough

Estimated time: 8–10 minutes.

## Demo Flow

1. **Introduction & Problem Statement (30s)**
   - *Say*: "Indian students and job seekers juggle scattered resumes, generic global job boards, and unstructured prep. Careerly connects resume evidence, India-focused job discovery, skill-gap prep, and application analytics in one platform."
2. **Registration & Login (45s)**
   - *Click*: Register a fresh demo account at `/register` → redirects to `/dashboard`.
   - *Technical*: `scrypt` password hashing, SHA-256 hashed session token in HTTP-only cookie, atomic SQLite transaction creating user + empty profile + session.
3. **Career Profile & Resume Upload (90s)**
   - *Click*: `/resume` → upload a sample PDF/DOCX resume → review extracted sections → Confirm & Save → view `/profile`.
   - *Technical*: Magic-byte validation (`%PDF-` / DOCX ZIP), transactional replacement, `resolveContainedPath()` path containment, Career Snapshot invalidation.
4. **Career Snapshot & Overview (45s)**
   - *Click*: `/dashboard` → highlight Setup Milestones checklist, evidence breakdown (Claimed vs. Project vs. Assessed vs. Learning), and Next Actions.
   - *Technical*: Powered by `career_snapshots` derived cache + `skill_evidence` provenance table.
5. **Bengaluru Job Search & India Discovery (60s)**
   - *Click*: `/discover` → click **Bengaluru** chip (or type `Bangalore` to show alias normalization).
   - *Fallback if optional Adzuna/Jooble keys aren't set*: Import one official company careers URL (e.g., Razorpay/Microsoft Bengaluru) using **Import Official Listing** so reviewers see instant matching & location filtering, and show the honest empty-state alternatives for cities with 0 synced jobs (e.g., `Jaipur`).
6. **India Company Directory (45s)**
   - *Click*: `/companies` → filter **Indian Companies**, **Global Tech in India**, or **Bengaluru**.
   - *Point out*: Clearly distinguishes **Directory only** (official careers page link) from **verified open** (only when non-expired vacancies exist).
7. **Job Matching & Saved Jobs (45s)**
   - *Click*: Open a job → show matched vs. missing skills → Save to Tracker (`/jobs`).
   - *Technical*: Unified `jobMatchingCore.ts` scoring engine ensures identical results across Discovery and Saved Jobs.
8. **Assessment & Mock Interview (90s)**
   - *Click*: `/assessments` (generate SQL/Java/Python quiz & submit) → `/mock-interview` (answer one question, show follow-up & feedback).
   - *Fallback if AI quota/network is unavailable*: Mention safe deterministic fallback bank and secret-free error handling.
9. **Learning Roadmap & Application Analytics (60s)**
   - *Click*: `/roadmaps` (toggle task completion with keyboard-accessible button) → `/career-analytics` (show funnel conversions & outcome guardrails).
10. **Wrap-Up (30s)**
    - Mention `51/51` passing automated tests, route-split `323.55 kB` initial JS bundle, security headers/rate limiting, and single-container Docker + SQLite backup readiness.
