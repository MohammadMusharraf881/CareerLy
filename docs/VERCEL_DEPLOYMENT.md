# Careerly — Vercel Deployment Configuration (No Render)

## 1. Architecture
Vercel Hobby hosts **both**:
- Static React 19 + Vite frontend (`client/dist`)
- Express backend as Node.js Serverless Function (`api/index.ts` → `/api/*`)

Because both live on the **same Vercel domain**, `careerly_session` cookies are **first-party** (`HttpOnly`, `SameSite=Lax`, `Secure`), eliminating cross-site third-party cookie blocking.

## 2. Configuration (`vercel.json`)
- `buildCommand`: `npm run build`
- `outputDirectory`: `client/dist`
- `rewrites`:
  - `/api/(.*)` → `/api/index`
  - `/((?!api/).*)` → `/index.html` (SPA routing fallback)
- `functions["api/index.ts"].maxDuration`: `30` seconds

## 3. Vercel Hobby Environment Variables
Set in **Vercel Project Settings → Environment Variables** (never put secrets in `VITE_*`!):
- `NODE_ENV=production`
- `CLIENT_ORIGIN=https://<your-vercel-app>.vercel.app`
- `SUPABASE_URL=`
- `SUPABASE_ANON_KEY=`
- `SUPABASE_SERVICE_ROLE_KEY=`
- `SUPABASE_DB_URL=`
- `SUPABASE_STORAGE_BUCKET=careerly-resumes`
- `GEMINI_API_KEY=` (and/or `GROQ_API_KEY=`)
- `AI_PROVIDER=gemini`
- `AI_DAILY_REQUEST_LIMIT=200`
- `AI_TIMEOUT_MS=20000`
- Optional: `HIMALAYAS_API_KEY=`, `YOUTUBE_API_KEY=`

## 4. Important Serverless Notes
- `api/index.ts` exports the Express `app` directly (no `app.listen()`).
- Vercel's `/tmp` is ephemeral — persistent resumes **must** use Supabase Storage (`careerly-resumes`).
- Free-tier Hobby limits apply (execution duration, request payload ~4.5 MB, serverless cold starts, bandwidth).
