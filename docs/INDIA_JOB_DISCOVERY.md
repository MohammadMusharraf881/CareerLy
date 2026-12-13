# Careerly — India-First Job Discovery Architecture

## 1. Modular Provider Architecture (`server/src/services/jobs/`)
All providers implement the common `JobProvider` interface (`searchJobs()`, `getProviderStatus()`), executed concurrently via `Promise.allSettled` so one provider timeout or error never breaks the entire search.

| Provider | API Key Required? | Endpoint / Registry | Scope |
|---|---|---|---|
| **Youth4work** (`youth4workProvider.ts`) | **No** | `POST https://mcp.youth4work.com/api/v1/public/tools/search_jobs` | Primary Indian jobs & internships (60 req/min/IP) |
| **Himalayas** (`himalayasProvider.ts`) | Optional (`HIMALAYAS_API_KEY`) | `GET https://himalayas.app/jobs/api/search?country=IN` | Remote jobs eligible for India (drops expired jobs, keeps original `applicationLink`) |
| **Greenhouse** (`greenhouseProvider.ts`) | **No** | Public job-board API (`boards-api.greenhouse.io`) | Curated public company boards (Razorpay, Groww, PhonePe) filtered for India |
| **Lever** (`leverProvider.ts`) | **No** | Public postings API (`api.lever.co/v0/postings/{site}`) | Curated public posting sites (Meesho, CRED, Paytm) filtered for India |
| **Adzuna / Jooble** | Optional (disabled by default) | Legacy optional sync | **Not required** for core functionality |

## 2. External Search Links (Never Scraped)
LinkedIn Jobs, Naukri, Indeed India, and Unstop do **not** offer free unrestricted public APIs. Careerly generates honest, clearly labeled external search links dynamically from the user's keyword and Indian city — never scraping and never presenting external boards as directly fetched results.

## 3. Location Normalization (`indiaLocations.ts`)
- Canonical hubs: Bengaluru (`Bangalore`, `blr`), Hyderabad, Pune, Mumbai, Delhi NCR (includes Delhi, New Delhi, Noida, Gurugram, Gurgaon, Faridabad, Ghaziabad), Chennai, Kolkata, Ahmedabad, Jaipur, Kochi, Chandigarh, Indore, Coimbatore, plus `Remote — India`, `Hybrid — India`, and `All India`.
- Worldwide remote jobs are explicitly marked `Global / Remote` and **never** misclassified as Bengaluru or `Remote — India`.

## 4. Attribution & Deduplication
- `deduplicateCommonJobs()` deduplicates by `(provider, externalJobId)` and normalized `applicationUrl`.
- Every card shows provider attribution and links directly to the original listing URL.
- Live API responses are cached in-memory for 5 minutes to protect free-tier rate limits.
