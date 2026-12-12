# Careerly — Phase 6: Unified Career Intelligence Integration

## 1. Architecture & Data Flow

Phase 6 connects Careerly's existing Phases 1–5 modules into a unified feedback loop backed by the central **Skill Evidence & Career Snapshot Core** (`skillNormalization.ts`, `skillEvidenceService.ts`, `careerSnapshotService.ts`, `snapshotInvalidation.ts`, and `jobMatchingCore.ts`):

```
Career Profile + Active Resume (PDF/DOCX) + Resume Versions
      │
      ├──► Skill Evidence Sync (`skill_evidence`) ──► Career Snapshot (`career_snapshots`)
      │         ▲                                              │
      │         │                                              ├─► Unified Job Matching (`jobMatchingCore.ts`)
      │         ├─ Assessments (per-topic & accuracy)          ├─► Learning Roadmaps (JD gaps + weak quiz topics)
      │         ├─ Mock Interviews (dimensions + turns)        ├─► Mock Interview Context (probes weak/unverified skills)
      │         ├─ Learning Progress (tasks + resources)       ├─► Unified Dashboard / Prep Hub / Readiness Actions
      │         └─ Applications & Outcomes (guardrail-safe)    └─► Career Assistant (snapshot-grounded Q&A)
      │
Domain Mutations ──► `invalidateCareerSnapshot(userId, reason)` (`is_stale = 1`)
```

---

## 2. Existing and Modified Services

- **Canonical Intelligence Core (Phase 2.1 Foundation reused)**:
  - [skillNormalization.ts](../../server/src/services/skillNormalization.ts) — Canonical `normalizeSkillKey`, `KNOWN_TECH_SKILLS`, `RELATED_SKILL_GROUPS`, `ROLE_SKILL_BENCHMARKS`, and `mapAssessmentCategoryToSkills`.
  - [skillEvidenceService.ts](../../server/src/services/skillEvidenceService.ts) — Idempotent synchronization of provenance-backed skill evidence across profiles, resumes, projects, work experience, topic-level assessments, mock interviews, practice answers, roadmaps, and learning resources.
  - [careerSnapshotService.ts](../../server/src/services/careerSnapshotService.ts) — Builds, caches, and serves `CareerSnapshot` (`getCareerSnapshot`, `refreshCareerSnapshot`, `evaluateRoleReadinessFromSnapshot`), including resume claim-vs-evidence comparison, interview dimension averages, learning lifecycle status, outcome insights, and unified `recommendedNextActions`.
  - [snapshotInvalidation.ts](../../server/src/services/snapshotInvalidation.ts) — Circular-dependency-free leaf invalidation helper (`invalidateCareerSnapshot`).
  - [jobMatchingCore.ts](../../server/src/services/jobMatchingCore.ts) — Single shared matching engine (`evaluateUnifiedJobMatch`).
- **Integrated Backend Modules**:
  - [readinessAndActionService.ts](../../server/src/services/readinessAndActionService.ts) — Consolidated `evaluateRoleReadiness` and `getNextBestActions` to read directly from `CareerSnapshot` instead of maintaining separate calculations; invalidates snapshots on goal/action updates.
  - [prepDashboardService.ts](../../server/src/services/prepDashboardService.ts) — Uses `CareerSnapshot` for `primaryNextAction`, `recommendedNextActions`, `readinessDistinction`, weak topics, and interview dimension averages.
  - [dashboardRoutes.ts](../../server/src/routes/dashboardRoutes.ts) — Embeds `intelligenceSummary` from `CareerSnapshot` in `GET /api/dashboard` while preserving Phase 1 response contracts.
  - [roadmapService.ts](../../server/src/services/roadmapService.ts) — Consumes `CareerSnapshot` to merge target job gaps with unresolved weak assessment topics without duplicating normalized skills or inflating proficiency on learning completion.
  - [interviewService.ts](../../server/src/services/interviewService.ts) — Injects snapshot weak assessment topics and unverified claimed skills into AI Mock Interview start and turn prompts.
  - [assistantService.ts](../../server/src/services/assistantService.ts) — Uses unified `CareerSnapshot` fields for both live AI prompts and deterministic fallback replies.
  - [jobService.ts](../../server/src/services/jobService.ts) & [jobMatchingService.ts](../../server/src/services/jobMatchingService.ts) — Share `evaluateUnifiedJobMatch` cleanly.

---

## 3. Database Tables & Relationships

All migrations are **strictly additive** in [database.ts](../../server/src/db/database.ts). Existing domain tables (`users`, `resumes`, `resume_extractions`, `career_profiles`, `target_jobs`, `resume_versions`, `learning_roadmaps`, `learning_resource_progress`, `assessment_attempts`, `mock_interviews`, `interview_practice_history`, `discovered_jobs`, `job_preferences`, `application_outcomes`, `next_best_actions_state`) remain authoritative.

1. **`skill_evidence`**:
   - Key fields: `id`, `user_id` (`FK -> users(id) ON DELETE CASCADE`), `normalized_skill`, `display_name`, `evidence_type`, `source_module`, `source_record_id`, `evidence_details`, `numeric_score`, `verification_level`, `observed_at`, `synced_at`.
   - Uniqueness & Indexes: `UNIQUE(user_id, normalized_skill, evidence_type, source_module, source_record_id)`, `idx_skill_evidence_user`, `idx_skill_evidence_user_skill`.
2. **`career_snapshots`**:
   - Key fields: `user_id` (`PRIMARY KEY`, `FK -> users(id) ON DELETE CASCADE`), `snapshot_json`, `version`, `is_stale`, `stale_reason`, `generated_at`, `last_error`, `updated_at`.
   - Index: `idx_career_snapshots_stale(user_id, is_stale)`.

---

## 4. API Endpoints

- `GET /api/intelligence/snapshot` — Auth-protected (`req.user!.id`). Returns cached fresh snapshot or lazily rebuilds when stale.
- `POST /api/intelligence/snapshot/refresh` — Auth-protected. Explicitly rebuilds snapshot and increments version atomically.
- `GET /api/intelligence/skills` — Auth-protected. Returns consolidated skill overviews (`skills`), raw provenance records (`evidence`), and summary counts.
- Updated snapshot-backed responses (backward-compatible):
  - `GET /api/dashboard` — Includes `intelligenceSummary` from `CareerSnapshot`.
  - `GET /api/prep/dashboard` — Includes `snapshotMeta`, `interviewDimensions`, and snapshot-backed `recommendedNextActions`.
  - `GET /api/intelligence/readiness`, `GET /api/intelligence/next-actions`, `POST /api/intelligence/next-actions/:key/state`, `GET /api/intelligence/report` — Consolidated onto `CareerSnapshot`.
  - `POST /api/roadmaps` — Merges target job gaps and assessment weak topics from `CareerSnapshot`.

---

## 5. Skill Evidence Methodology

`syncUserSkillEvidence(userId)` runs inside a `BEGIN IMMEDIATE ... COMMIT` SQLite transaction and removes stale rows no longer present upstream, guaranteeing **idempotency** and zero double-counting:

- **`claimed`**: Skills listed in `career_profiles.skills` or extracted in the active `resume_extractions` row (`verification_level = 'claimed_only'`).
- **`project_evidenced`**: Technologies and mentioned skills in `profile.projects` or `profile.workExperience` (`verification_level = 'practical_evidence'`).
- **`assessed`**: Per-topic question accuracy + category mapping from `assessment_attempts`. Scores >= 70% outside `weakTopics` receive `assessment_verified`; < 70% or flagged topics receive `assessment_needs_review` (never inflating proficiency on weak attempts).
- **`interview_observed`**: Skills discussed in completed `mock_interviews` or `interview_practice_history` (`interview_observed` >= 65; `interview_needs_review` < 65), deduplicated per session/entry ID. Mock turn criteria also populate dimension averages (`technicalKnowledgeAvg`, `communicationAvg`, `problemSolvingAvg`).
- **`learning_completed`**: Completed tasks in `learning_roadmaps` and completed entries in `learning_resource_progress` (`verification_level = 'learning_in_progress'`). `learningSignals.skillsStatus` separates `not_started`, `started`, `completed`, and `assessed` — **completing learning never marks a skill proficient or verified**.

---

## 6. Career Snapshot Generation, Invalidation & Failure Recovery

- **Invalidation**: Every authoritative write in profile, resume upload/delete, resume improvement studio, saved/discovered jobs, preferences, assessments, interviews, roadmaps, learning resources, goals, next-action states, and application outcomes calls `invalidateCareerSnapshot(userId, reason)`.
- **Caching & Concurrency**: Fresh reads (`is_stale = 0`) return cached `snapshot_json` without rebuilding. Concurrent lazy stale reads coalesce onto one in-flight promise (`inFlightLazyRebuilds`), and explicit refreshes serialize per user (`rebuildQueues`).
- **Failure Recovery**: If rebuilding fails after invalidation and a valid prior `snapshot_json` exists, `career_snapshots` keeps the prior snapshot, version, and `generated_at`, sets `is_stale = 1` + `last_error`, and returns `freshnessStatus: 'stale'`.

---

## 7. Unified Job Matching Logic

Both `/api/jobs` (`jobService.ts`) and `/api/discovery/*` (`jobMatchingService.ts`) call `evaluateUnifiedJobMatch(profile, prefs, job)` in [jobMatchingCore.ts](../../server/src/services/jobMatchingCore.ts):

- **Skill Alignment (`0–85` pts)**: Weighted coverage of required skills (80% weight when preferred skills exist; 100% otherwise) + preferred skills (20% weight). Exact/profile-text matches score `1.0x`; `RELATED_SKILL_GROUPS` partial matches score `0.5x`.
- **Context Bonus (`0–15` pts)**: `+5` experience range satisfaction, `+5` target role match, `+5` location or remote/hybrid arrangement match. Clamped to `[10, 100]`.
- **Parity Guarantee**: Saved discovered jobs join `discovered_jobs` metadata inside `jobService.ts` so saved jobs and discovery cards produce identical scores and breakdowns (`matchedSkills`, `partialMatches`, `missingCriticalSkills`).
- **No Fabricated ATS/Probability Claims**: Scores represent transparent skill/preference alignment only.

---

## 8. Recommendation & Outcome Feedback Logic

- `recommendedNextActions` in `CareerSnapshot` is the single prioritized action queue powering `/dashboard`, `/prep-dashboard`, `/readiness`, and Career Assistant.
- Every recommendation includes `priority`, `reason`, `supportingData`, `supportingEvidence[]`, `sourceModule`, `path`, and `cta`, and respects `next_best_actions_state`.
- **Outcome Guardrail**: `application_outcomes` and funnel signals (e.g., rejections prior to interviews vs interview-stage drops without mock interviews) contribute transparent strategy suggestions (`outcomeAdjustedInsights`) while explicitly stating that outcomes never prove an unverified skill deficiency.

---

## 9. Testing Results

Automated server test suite (`npm test` -> `node --test --import tsx tests/**/*.test.ts`):
- **Total**: **38/38 passing** across **11 suites** (including Phases 1–5 regression suites, `phase21IntelligenceCore.test.ts`, and `phase6UnifiedIntelligence.test.ts`).
- Production build (`npm run build`): both `careerly-client` (`tsc -b && vite build`) and `careerly-server` (`tsc`) built cleanly with exit code `0`.

---

## 10. Known Limitations

- Per-user snapshot concurrency queues (`rebuildQueues`, `inFlightLazyRebuilds`) are in-memory per Node.js process, assuming single-instance SQLite deployment.
- Existing `MOCK_ASSESSMENT` fallback bank has curated starter items; live Gemini/Groq credentials remain needed for dynamic AI MCQs and conversational mock interviews.
- Longitudinal historical readiness delta charts (`career_insights_history`) are intentionally left out of Phase 6 for future analytics extensions.
