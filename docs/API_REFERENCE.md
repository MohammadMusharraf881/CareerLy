# Careerly — REST API Reference

Base prefix: `/api`
Authentication: HTTP-only cookie (`careerly_session`) or `Authorization: Bearer <token>`. All protected routes return `401` when unauthenticated or expired.

---

## 1. Health & Telemetry (`server/src/app.ts`)
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/health` | Public | Liveness check `{ status: "ok", service: "careerly-api" }`. |
| `GET` | `/api/health/integrations` | Public | Secret-free integration availability (`ai`, `youtubeConfigured`, `adzunaIndiaConfigured`, `joobleIndiaConfigured`, `missingRequired`, `missingOptional`). |
| `GET` | `/api/health/usage` | Required | Scoped AI usage summary for the authenticated user (`todayCalls`, `dailyLimit`, `remainingToday`, `todayByFeature`). |

## 2. Authentication (`/api/auth`)
| Method | Endpoint | Auth | Notes |
|---|---|---|---|
| `POST` | `/register` | Public (rate-limited) | Creates user + empty profile + session transactionally. Validates email, password strength (8–128 chars), confirmPassword, termsAccepted. |
| `POST` | `/login` | Public (rate-limited) | Verifies `scrypt` hash, sets HTTP-only cookie (`rememberMe` extends TTL to 30d). |
| `POST` | `/logout` | Public | Revokes server-side session for cookie or Bearer token and clears cookie. |
| `GET` | `/me` | Required | Returns authenticated `{ user }`. |
| `PATCH` | `/account` | Required | Updates `fullName`. |
| `DELETE` | `/account` | Required | Requires password confirmation; deletes DB row first, then upload dir. |

## 3. Resume & Profile (`/api/resume`, `/api/profile`, `/api/dashboard`)
| Method | Endpoint | Auth | Notes |
|---|---|---|---|
| `GET` | `/api/resume` | Required | Active resume metadata, extracted profile, and warnings. |
| `POST` | `/api/resume/upload` | Required (rate-limited) | Multipart `resume` (PDF/DOCX ≤ 5 MB, magic-byte & null-byte validated). Transactional replacement. |
| `DELETE` | `/api/resume` | Required | Removes active resume DB row & file; preserves confirmed profile. |
| `GET` | `/api/profile` | Required | Returns saved profile + stage-aware completion breakdown. |
| `PUT` | `/api/profile` | Required | Saves/updates profile, syncs evidence, invalidates Career Snapshot. |
| `GET` | `/api/dashboard` | Required | Overview summary, completion, resume status, notifications, and `intelligenceSummary` from `getCareerSnapshot()`. |

## 4. Target Jobs & Application Tracker (`/api/jobs`)
| Method | Endpoint | Auth | Notes |
|---|---|---|---|
| `GET` | `/api/jobs` | Required | Lists user's tracked jobs with unified match scores. |
| `POST` | `/api/jobs` | Required | Saves a job description & extracts requirements. |
| `GET` | `/api/jobs/:id` | Required | Single tracked job with skill-gap analysis. |
| `PATCH` | `/api/jobs/:id/status` | Required | Updates application stage & appends `application_status_history`. |
| `DELETE` | `/api/jobs/:id` | Required | Removes tracked job (owned by user). |

## 5. Job Discovery & India Company Directory (`/api/discovery`)
| Method | Endpoint | Auth | Notes |
|---|---|---|---|
| `POST` | `/sync` | Required | Body `{ query?, location? }`. Queries configured providers (Adzuna India, Jooble India, Remotive, Arbeitnow). Returns `{ syncedCount, indiaCount, duplicatesRemoved, sourcesChecked, skippedOptional, errors, alertsTriggered }`. |
| `POST` | `/import` | Required | Imports a verified listing from an official company career page URL (`sourceUrl`, `applyUrl`). |
| `GET` | `/search` | Required | Query: `query`, `skills`, `company`, `industry`, `location` (alias-normalized for India), `experienceLevel`, `employmentType`, `workArrangement`, `minSalaryLpa`, `postedWithinDays`, `education`, `includeExpired`, `sortBy`, `page`, `limit`. Returns `{ jobs, total, page, limit, normalizedLocation, alternatives, emptyMessage }`. |
| `GET` | `/recommendations` | Required | Explainable categorized recommendations. |
| `GET/PUT` | `/preferences` | Required | User job discovery preferences. |
| `POST` | `/compare` | Required | Body `{ jobIds }` (≥ 2 jobs). |
| `GET/POST` | `/alerts` | Required | List / create smart job alerts. |
| `PATCH/DELETE` | `/alerts/:id` | Required | Toggle / delete alert. |
| `POST` | `/alerts/notifications/:id/read` | Required | Marks notification read. |
| `GET` | `/companies` | Required | Query: `origin` (`indian`/`global_in_india`), `category` (`it_services`/`product_startup`/`global_tech_india`/`consulting_finance`), `location`, `search`, `hiringOnly`. Merges 62 curated India employers with discovered companies; `isActivelyHiring` is strictly `openOpportunitiesCount > 0`. |
| `GET` | `/analytics` | Required | Job discovery analytics. |
| `GET` | `/jobs/:id` | Required | Job intelligence detail view. |
| `POST` | `/jobs/:id/save` | Required | Saves discovered job to `target_jobs`. |
| `POST` | `/jobs/:id/report` | Required | Flags suspicious listing. |

## 6. Preparation & AI (`/api/resume-improvement`, `/api/roadmaps`, `/api/interviews`, `/api/assessments`, `/api/prep`)
- `/api/resume-improvement`: `GET /`, `POST /analyze`, `PATCH /:versionId/suggestions/:sugId`, `GET /:versionId/export`, `DELETE /:versionId`
- `/api/roadmaps`: `GET /`, `POST /`, `PATCH /:id/tasks/:taskId`, `PATCH /:id/proficiency`, `PATCH /:id/target-date`, `DELETE /:id`
- `/api/interviews`: `GET /questions`, `POST /questions/generate`, `PATCH /questions/:id/bookmark`, `POST /questions/:id/evaluate`, `GET /mock`, `POST /mock`, `GET /mock/:id`, `POST /mock/:id/answer`, `POST /mock/:id/complete`
- `/api/assessments`: `GET /meta`, `GET /questions`, `POST /submit`, `POST /bookmark`
- `/api/prep`: `GET /dashboard`, `GET /assistant`, `POST /assistant`, `DELETE /assistant`

## 7. Career Intelligence (`/api/intelligence`)
- `GET /snapshot`, `POST /snapshot/refresh`, `GET /skills`
- `GET /analytics`, `POST /outcomes`, `GET /readiness`
- `GET /next-best-actions`, `PATCH /next-best-actions/:id`, `POST /roadmap-evolve`
- `GET /goals`, `POST /goals`, `PATCH /goals/:id/milestones/:mId`, `DELETE /goals/:id`
- `GET /report`, `GET /privacy`, `PUT /privacy`

## 8. Ecosystem (`/api/ecosystem`)
- Public: `GET /portfolio/public/:slug` (respects `is_public = 1` & visibility flags)
- Protected: `GET/PUT /portfolio`, `GET /learning-resources`, `GET /learning-resources/youtube`, `POST /learning-resources/:id/toggle`, `GET/POST /transitions`, `DELETE /transitions/:id`, `GET/POST /mentors`, `POST /mentors/sessions`, `PATCH /mentors/sessions/:id`, `POST /mentors/:id/report`, `GET/POST /institutions`, `POST /institutions/join`, `GET /institutions/:id`, `POST /institutions/:id/opportunities`, `GET /employer/jobs`, `POST /employer/profile`, `POST /employer/jobs`, `POST /employer/jobs/:id/apply`, `GET /employer/candidates`, `GET/PUT /settings`
