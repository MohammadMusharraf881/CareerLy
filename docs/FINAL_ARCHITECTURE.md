# Careerly — Final Target Architecture

```text
Vercel (Hobby — Zero Cost, No Card Required)
├── Static React 19 + Vite Frontend (client/dist)
│   └── Route-split SPA (323.89 kB initial JS, relative /api/*)
└── Node.js Serverless Function (api/index.ts)
    └── Existing Express 4 API (13 routers, auth, AI, India discovery)

Supabase (Free Tier — Zero Cost, No Card Required)
├── PostgreSQL Database (41 tables, ap-south-1 Mumbai recommended)
└── Private Storage Bucket: careerly-resumes (signed download URLs)

External Providers (Server-side only)
├── Youth4work Public API (India jobs & internships, no key)
├── Himalayas Remote Jobs API (country=IN, optional key)
├── Greenhouse & Lever Public Company Boards (India-filtered, no key)
├── External Search Links: LinkedIn, Naukri, Indeed India, Unstop (never scraped)
└── Google Gemini & Groq AI APIs (fallback, quotas, secret redaction)
```

For full ER diagrams and REST API reference, see [CAREERLY_DATABASE_SCHEMA.md](architecture/CAREERLY_DATABASE_SCHEMA.md) and [API_REFERENCE.md](API_REFERENCE.md).
