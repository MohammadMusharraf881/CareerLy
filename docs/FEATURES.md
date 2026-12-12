# Careerly — Features Guide

| Feature | Status | Problem Solved | Key Backend / DB | AI Involvement | Limitations |
|---|---|---|---|---|---|
| Auth & Account Management | Completed | Secure personal workspace | `authService.ts`, `users`, `sessions` (`scrypt`, HTTP-only cookies) | None | Single-process rate limiter |
| Resume Upload & Extraction | Completed | Converts PDF/DOCX into structured editable profile | `resumeService.ts`, `fileValidation.ts`, `resumes`, `resume_extractions` | Rule/parser extraction (no fabrication) | Scanned image-only PDFs unsupported |
| Career Profile Editor | Completed | Editable, stage-aware career record | `profileService.ts`, `career_profiles` | None | User reviews extracted claims |
| India Job Discovery | Completed (API-dependent) | Discover city-specific Indian tech jobs | `indiaLocations.ts`, `jobDiscoveryService.ts`, `discovered_jobs` | None | City-level live feeds require optional `ADZUNA_*` or `JOOBLE_API_KEY` |
| India Company Directory | Completed | Browse 62 recognizable Indian & global-in-India employers | `indiaCompaniesDirectory.ts`, `discoveryIntelligenceService.ts` | None | Directory presence ≠ active hiring |
| Unified Job Matching | Completed | Consistent explainable match across Discovery & Saved Jobs | `jobMatchingCore.ts` | Deterministic skill evidence | Not a hiring probability |
| Career Snapshot & Skill Evidence | Completed | Single provenance-backed career intelligence view | `skillEvidenceService.ts`, `careerSnapshotService.ts`, `skill_evidence`, `career_snapshots` | None (deterministic) | In-process refresh lock |
| Resume Improvement Studio | Completed | Tailor existing resume bullets without inventing skills | `resumeImprovementService.ts`, `resume_versions` | Gemini / Groq (structured JSON) | Requires AI API key |
| Learning Roadmaps | Completed | Prioritize skill gaps into weekly plans | `roadmapService.ts`, `learning_roadmaps` | Gemini / Groq + deterministic gaps | Course completion ≠ proficiency |
| Assessments | Completed | Dynamic MCQs & weak-topic tracking | `assessmentService.ts`, `assessment_attempts` | Gemini / Groq with safe fallback | Fallback bank used if no key |
| Mock Interviews (Text + Voice) | Completed | Multi-turn interview practice & speech clarity tips | `interviewService.ts`, `mock_interviews` | Gemini / Groq + browser STT/TTS | Non-biometric feedback only |
| Career Analytics & Funnel | Completed | Real recorded application conversion & outcome tracking | `careerAnalyticsService.ts`, `application_outcomes` | None | Small samples flagged |
| Career Companion | Completed | Context-aware Q&A grounded in actual user data | `assistantService.ts`, `assistant_messages` | Gemini / Groq | Bounded by recorded data |
| Ecosystem (Portfolio, Mentors, Campus, Employers) | Completed (Pilot) | Shareable portfolio, mentoring, campus placements, employer consent | `portfolioAndTransitionService.ts`, `ecosystemNetworkService.ts` | None | External payment/email not integrated |
