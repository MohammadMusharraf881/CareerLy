# Careerly

AI-powered career development, intelligent job discovery, and application management platform focused on the Indian job market.

## Features (Phases 1–6)
- **Phase 1 — Career Foundation**: Secure auth (`scrypt` + HTTP-only sessions), PDF/DOCX resume upload & extraction, editable career profile, career-stage-aware completeness.
- **Phase 2 — Career Preparation**: Resume Improvement Studio, Personalized Learning Roadmaps, Interview Prep, Conversational Mock Interviews, Online Assessment Practice, Preparation Hub, Career Assistant.
- **Phase 3 — Intelligent Job Discovery**: Live public job feed sync (Remotive & Arbeitnow), multi-filter search, explainable matching & Smart Apply Readiness, Job Comparison, Smart Alerts, Company Explorer, Discovery Analytics.
- **Phase 4 — Career Intelligence**: Comprehensive Career Analytics, Application Funnel Intelligence, Outcome Analysis, Role Readiness, Next-Best-Action Engine, Roadmap Evolution, Career Goals & Growth Reports.
- **Phase 5 — Ecosystem**: Voice-enabled Mock Interviews (STT + TTS + speech clarity feedback), Shareable Career Portfolio (`/p/:slug`), Official Learning Resources + YouTube Tutorials, Career Transition Planner, Mentor Network, College Placement Cell, Employer Pilot with explicit candidate consent & audit logs.
- **Phase 6 — Unified Career Intelligence Integration**: Provenance-backed Skill Evidence (`skill_evidence`), cached/invalidated Career Snapshot (`career_snapshots`), unified job matching (`jobMatchingCore`), assessment-informed roadmaps & mock interviews, outcome feedback loop, and consistent frontend intelligence cards across Overview, Profile, Preparation Hub, Readiness, Jobs, Assessments, and Roadmaps. See [docs/phase-6/PHASE_6_UNIFIED_CAREER_INTELLIGENCE.md](docs/phase-6/PHASE_6_UNIFIED_CAREER_INTELLIGENCE.md).

## Quick Setup & API Keys

1. **Install dependencies** (already installed if cloned locally):
   ```bash
   npm install && npm --prefix server install && npm --prefix client install
   ```
2. **Add your API keys** in `.env` (see [docs/API_SETUP.md](docs/API_SETUP.md) for free-tier instructions):
   - Required (at least one): `GEMINI_API_KEY` or `GROQ_API_KEY`
   - Optional: `YOUTUBE_API_KEY`
3. **Run in development**:
   ```bash
   npm run dev
   ```
4. **Run automated tests**:
   ```bash
   npm test
   ```
5. **Production build**:
   ```bash
   npm run build
   npm start
   ```
