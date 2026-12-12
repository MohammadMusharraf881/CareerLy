# Careerly — Database Schema (`node:sqlite` / SQLite WAL)

Source of truth: `server/src/db/database.ts`.

## 1. Pragmas & Operational Settings

- `PRAGMA foreign_keys = ON;` — Enforces referential integrity across all `ON DELETE CASCADE` relationships.
- `PRAGMA busy_timeout = 5000;` — Waits up to 5s on concurrent write contention before returning `SQLITE_BUSY`.
- `PRAGMA journal_mode = WAL;` — Enabled for file-based databases (`careerly.db`, excluding `:memory:`).

## 2. Core Entity-Relationship Diagram

```mermaid
erDiagram
    users ||--o{ sessions : has
    users ||--|| career_profiles : owns
    users ||--o{ resumes : uploads
    resumes ||--o| resume_extractions : extracts
    users ||--o{ target_jobs : tracks
    discovered_jobs ||--o{ target_jobs : linked_to
    target_jobs ||--o{ application_status_history : logs
    target_jobs ||--o{ application_outcomes : records
    users ||--o{ skill_evidence : proves
    users ||--|| career_snapshots : caches
    users ||--o{ assessment_attempts : completes
    users ||--o{ mock_interviews : practices
    users ||--o{ learning_roadmaps : follows
    users ||--o{ resume_versions : versions
    users ||--o{ job_alerts : configures
    job_alerts ||--o{ job_alert_notifications : emits
    users ||--o| career_portfolios : shares
    users ||--o{ mentoring_sessions : books
    mentors ||--o{ mentoring_sessions : hosts
    institutions ||--o{ institution_memberships : enrolls
    users ||--o{ institution_memberships : joins
    employers ||--o{ employer_jobs : posts
    employer_jobs ||--o{ employer_applications : receives
```

## 3. Complete Table Inventory (41 Tables)

### Authentication & Core Foundation
| Table | Primary Key | Key Columns & Foreign Keys | Purpose |
|---|---|---|---|
| `users` | `id` | `full_name`, `email` (`UNIQUE`), `password_hash`, `terms_accepted_at` | User accounts (scrypt hashed passwords). |
| `sessions` | `id` | `user_id` (FK `users`), `token_hash` (`UNIQUE`), `remember_me`, `expires_at` | Server-side SHA-256 session tokens. |
| `resumes` | `id` | `user_id` (FK `users`), `original_filename`, `stored_filename`, `mime_type`, `is_active` | Resume file metadata & active status. |
| `resume_extractions` | `id` | `resume_id` (`UNIQUE`, FK `resumes`), `user_id` (FK `users`), `raw_text`, `extracted_json` | Extracted resume text & structured JSON. |
| `career_profiles` | `user_id` | `user_id` (FK `users`), `career_stage`, `profile_json` | Confirmed user career profile. |

### Jobs, Applications & Discovery (Phases 1, 3, 4, 10)
| Table | Primary Key | Key Relationships | Purpose |
|---|---|---|---|
| `target_jobs` | `id` | `user_id` (FK `users`), `discovered_job_id` (nullable link) | Saved/tracked jobs & application status. |
| `discovered_jobs` | `id` | `(source_name, external_id)` | Normalized public/imported job listings with `city`, `state`, `country`, `work_arrangement`, `freshness_status`, `suspicious_flags_json`. |
| `companies` | `id` | `name` | Metadata for employers seen in synced job feeds (merged at read time with `indiaCompaniesDirectory.ts`). |
| `job_preferences` | `user_id` | `user_id` (FK `users`) | Target roles, locations, salary, career goals. |
| `job_alerts` | `id` | `user_id` (FK `users`) | Saved alert rules. |
| `job_alert_notifications` | `id` | `user_id`, `alert_id`, `job_id` | Deduplicated alert notifications. |
| `job_activity_log` | `id` | `user_id`, `job_id`, `action` | Real job view/save/apply/compare/report logs. |
| `application_status_history` | `id` | `user_id`, `target_job_id` | Stage transition audit trail. |
| `application_outcomes` | `id` | `user_id`, `target_job_id` | Recorded outcomes (assessment/interview/offer/rejected/withdrawn). |

### Career Preparation & AI (Phase 2)
| Table | Purpose |
|---|---|
| `resume_versions` | Tailored resume versions, suggestions, and change history per user. |
| `learning_roadmaps` | Skill-gap-informed weekly roadmaps and task completion states. |
| `interview_questions` | Grounded interview questions & bookmarks per user. |
| `interview_practice_history` | Submitted practice answers & AI feedback history. |
| `mock_interviews` | Multi-turn text/voice mock interview transcripts & evaluation reports. |
| `assessment_attempts` | Generated assessments, answers, scores, and weak topics. |
| `bookmarked_assessment_questions` | User-bookmarked assessment questions for revision. |
| `assistant_messages` | Career Companion conversation history per user. |

### Career Intelligence & Caching (Phases 2.1, 4, 6)
| Table | Purpose |
|---|---|
| `skill_evidence` | Provenance-backed skill evidence (`UNIQUE(user_id, normalized_skill, evidence_type, source_module, source_record_id)`). |
| `career_snapshots` | Rebuildable derived cache per user (`snapshot_json`, `version`, `is_stale`, `stale_reason`, `generated_at`, `last_error`). |
| `next_best_actions_state` | Dismissed/completed states for prioritized actions. |
| `career_goals` | User-defined career goals and milestones. |
| `analytics_preferences` | Analytics privacy toggles. |

### Ecosystem & Telemetry (Phase 5 & API Foundation)
| Table | Purpose |
|---|---|
| `career_portfolios` | Shareable `/p/:slug` settings & section visibility flags. |
| `learning_resource_progress` | Completion status for curated external learning resources. |
| `mentors` | Mentor pilot profiles & verification status. |
| `mentoring_sessions` | Requested/scheduled sessions, feedback, ratings. |
| `institutions` | College/university placement cell workspaces & invite codes. |
| `institution_memberships` | Role-based membership (`placement_officer`/`student`) & sharing consent. |
| `institution_opportunities` | Campus placement postings. |
| `employers` | Registered employer pilot profiles. |
| `employer_jobs` | Employer-posted job listings. |
| `employer_applications` | Applications submitted to employer listings. |
| `transition_plans` | Career transition planner records. |
| `user_ecosystem_settings` | Language, country, currency, `candidateDiscoveryConsent`. |
| `ecosystem_audit_logs` | Access & consent audit trail. |
| `api_usage_logs` | Per-call AI provider telemetry (`user_id`, `provider`, `model`, `feature`, tokens, `latency_ms`, `success`, `error_code`). |

## 4. Phase 10 Changes

No destructive schema migrations were required for Phase 10. Existing `discovered_jobs` columns (`location`, `city`, `state`, `country`, `work_arrangement`) already supported Indian city-level storage; Phase 10 improved normalization/filtering logic in `indiaLocations.ts` and `jobDiscoveryService.ts`, and added the curated in-code `indiaCompaniesDirectory.ts` merged at query time without altering user tables or inflating active hiring counts.

## 5. Key Transactions & Data Ownership

- All user-owned tables are isolated by `user_id` derived exclusively from `req.user!.id`.
- `registerUser()` (`users` + `career_profiles` + `sessions`) and `uploadAndProcessResume()` (`resumes` + `resume_extractions`) execute inside explicit `BEGIN IMMEDIATE ... COMMIT / ROLLBACK` transactions.
