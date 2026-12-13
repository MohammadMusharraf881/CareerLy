# Careerly — Step-by-Step Final Deployment Guide (Vercel + Supabase, Free Tier)

> **No Render, no credit card, no paid plans required.**

1. **Use your existing GitHub-linked Supabase account**: open [supabase.com/dashboard](https://supabase.com/dashboard).
2. **Create a Free Supabase project** in **South Asia (Mumbai) `ap-south-1`**.
3. **Run database schema**: open SQL Editor → paste [`supabase/migrations/0001_initial_schema.sql`](../supabase/migrations/0001_initial_schema.sql) → click **Run**.
4. **Create private storage bucket**: Storage → New bucket → name **`careerly-resumes`** → **Public: OFF** → max file size **5 MB**.
5. **Copy Supabase credentials**: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_URL` (Transaction Pooler port `6543`).
6. *(Optional)* **Import existing local SQLite records**: run `scripts/migrate-sqlite-to-postgres.ts` (never deletes your local `careerly.db`).
7. **Push updated repository to GitHub** (verify `git status` shows no `.env`, `*.db`, or `uploads/`).
8. **Import GitHub repo into Vercel** (Hobby plan, no card required).
9. **Confirm build settings** (automatically read from `vercel.json`): Build Command `npm run build`, Output Directory `client/dist`.
10. **Add Environment Variables** in Vercel Project Settings (never commit real keys; never prefix secrets with `VITE_`).
11. **Deploy** and note your `https://<app>.vercel.app` URL.
12. **Set `CLIENT_ORIGIN`** to `https://<app>.vercel.app` in Vercel env vars and trigger one redeploy.
13. **Verify post-deploy**:
    - `GET /api/health` returns `200 { status: "ok" }`
    - `GET /api/health/integrations` reports `youth4workPublicApi: true`, `himalayasPublicApi: true`, `supabaseStorageConfigured: true`
    - Register/login, upload a PDF/DOCX resume, run **Search Live India Feeds** on `/discover`, test AI assessment/mock interview, and confirm data persists across redeploys.

*Reminder*: Free-tier quotas and inactivity rules (Supabase pauses after 7 days idle; Vercel Hobby caps function duration & bandwidth) can change over time.
