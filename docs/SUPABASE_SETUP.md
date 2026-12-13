# Careerly — Supabase Free Setup Guide

You already have a Supabase account created via GitHub — do **not** register again.

## 1. Create a Free Supabase Project
1. Sign in at [supabase.com/dashboard](https://supabase.com/dashboard) using GitHub.
2. Click **New project**.
3. Choose the **Free** plan ($0/month, no credit card required).
4. Set a strong database password and save it in your password manager (never commit it to Git).
5. **Recommended Region**: **South Asia (Mumbai) — `ap-south-1`** for lowest latency in India.
6. Click **Create new project** and wait ~2 minutes.

## 2. Collect Your Credentials
Go to **Project Settings → API** and **Project Settings → Database**:
- `SUPABASE_URL`: Project URL (`https://<ref>.supabase.co`)
- `SUPABASE_ANON_KEY`: `anon` public key
- `SUPABASE_SERVICE_ROLE_KEY`: `service_role` secret key (**backend-only; NEVER put in `VITE_*`!**)
- `SUPABASE_DB_URL`: Connection string → select **Transaction Pooler (port 6543)** for serverless deployments.

## 3. Apply the Database Schema (41 Tables)
1. Open **SQL Editor** in the Supabase dashboard.
2. Paste the contents of [`supabase/migrations/0001_initial_schema.sql`](../supabase/migrations/0001_initial_schema.sql).
3. Click **Run** (all statements use `IF NOT EXISTS` and are safe to re-run).

## 4. Import Existing Local SQLite Data (Optional)
Your original `server/data/careerly.db` is read strictly read-only and never deleted:
```bash
SUPABASE_URL=https://<ref>.supabase.co \
SUPABASE_SERVICE_ROLE_KEY=<your-service-role-key> \
node --import tsx scripts/migrate-sqlite-to-postgres.ts
```

## 5. Create Private Storage Bucket for Resumes
1. Open **Storage → New bucket**.
2. Name: **`careerly-resumes`**
3. **Public bucket**: **OFF** (keep it strictly **Private**!).
4. File size limit: **5 MB**.
5. Allowed MIME types: `application/pdf`, `application/vnd.openxmlformats-officedocument.wordprocessingml.document`.
6. Because the backend uses `SUPABASE_SERVICE_ROLE_KEY` server-side with user-scoped `<userId>/<filename>` paths and short-lived signed download URLs, keep client/anon access policies **disabled** (deny all public/anon reads).

## 6. Free-Tier Limitations (No Credit Card Required)
- 500 MB PostgreSQL database space, 1 GB file storage, 5 GB bandwidth/month.
- Inactive free projects **pause after 7 consecutive days** (unpause anytime from the dashboard).
- Never enable Pro upgrades or paid add-ons unless you explicitly decide to scale later.
