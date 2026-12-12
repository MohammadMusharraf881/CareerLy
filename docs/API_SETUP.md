# Careerly API Setup & Integration Guide

Careerly uses a centralized backend AI & API architecture so your secret keys never appear in frontend code, Git history, logs, or API responses.

---

## 1. Which APIs Careerly Uses

| Integration | Purpose | Required? | Cost / Free Tier | Official Docs |
|---|---|---|---|---|
| **Google Gemini API** (`@google/genai`) | Dynamic assessments, conversational mock interviews, resume summary tailoring, AI Career Companion | **Yes** (or Groq) | Free tier available via Google AI Studio (no credit card required; subject to RPM/TPM/RPD limits) | [ai.google.dev](https://ai.google.dev/) |
| **Groq API** (`groq-sdk`) | Fast open-weight LLM inference & automatic fallback if Gemini is rate-limited or unconfigured | **Yes** (if not using Gemini) | Free tier available via Groq Console (no credit card required; subject to per-model RPM/TPM/RPD limits) | [console.groq.com](https://console.groq.com/) |
| **YouTube Data API v3** | Dynamic video tutorial search in Learning & Transitions | **Optional** | Free daily quota (10,000 units/day default) via Google Cloud Console | [developers.google.com/youtube/v3](https://developers.google.com/youtube/v3) |
| **Remotive & Arbeitnow Public APIs** | Live remote/tech job discovery | **No key needed** | Free public JSON APIs | `remotive.com/api/remote-jobs`, `arbeitnow.com/api/job-board-api` |
| **Browser Web Speech API** | Voice-to-text answers (`SpeechRecognition`) & spoken AI questions (`speechSynthesis`) | **No key needed** | Built into modern Chromium/Edge browsers | MDN Web Speech API |

---

## 2. Where to Obtain Each API Key

1. **Google Gemini API Key (`GEMINI_API_KEY`)**:
   - Visit [Google AI Studio](https://aistudio.google.com/) and sign in with your Google account.
   - Click **Get API key** → **Create API key**.
   - Inspect your project's active free-tier limits at [aistudio.google.com/rate-limit](https://aistudio.google.com/rate-limit).
   - *Privacy note:* On the free tier, Google states that API data may be reviewed to improve Google products. Avoid pasting unnecessary sensitive personal identifiers.

2. **Groq API Key (`GROQ_API_KEY`)**:
   - Visit [Groq Console](https://console.groq.com/) and sign in.
   - Go to **API Keys** → **Create API Key**.
   - Check your model-specific rate limits at [console.groq.com/settings/limits](https://console.groq.com/settings/limits).

3. **YouTube Data API Key (`YOUTUBE_API_KEY`) — Optional**:
   - Visit [Google Cloud Console](https://console.cloud.google.com/), enable **YouTube Data API v3**, and create an API key under **Credentials**.

---

## 3. Where to Paste Your Keys

A `.env` file has already been created in the project root (`c:\Users\Asus\Desktop\CareerLy\.env`). Open it and paste your keys:

```env
AI_PROVIDER=gemini
GEMINI_API_KEY=your_gemini_key_here
GROQ_API_KEY=your_groq_key_here
YOUTUBE_API_KEY=your_youtube_key_here
```

- At least **one** of `GEMINI_API_KEY` or `GROQ_API_KEY` is required for dynamic AI features.
- Providing **both** enables automatic fallback if your primary provider hits a rate limit (`429`).

---

## 4. Starting & Testing the Integrations

1. **Start Careerly**:
   ```bash
   npm run dev
   ```
2. **Verify API Health (without exposing secrets)**:
   Open `http://localhost:4000/api/health/integrations` in your browser or run:
   ```bash
   curl http://localhost:4000/api/health/integrations
   ```
   Confirm `ai.configured: true` and `ai.activeProvider` matches your `.env`.
3. **Test Live AI Features**:
   - **Dynamic Assessments (`/assessments`)**: Start a quiz and verify the badge shows **AI Generated**.
   - **Conversational Mock Interview (`/mock-interview`)**: Start a session, answer a turn, and verify contextual follow-up questions.
   - **Career Companion (`/assistant`)**: Ask *"What should I focus on this week?"*
   - **YouTube Tutorials (`/learning-resources`)**: Search a topic if `YOUTUBE_API_KEY` is set.

---

## 5. Switching AI Providers & Handling Quotas

- **Switch primary provider**: Change `AI_PROVIDER=groq` (or `gemini`) in `.env` and restart the server.
- **Override model**: Set `AI_MODEL=` (defaults to `gemini-2.5-flash` for Gemini and `llama-3.3-70b-versatile` for Groq).
- **Daily quota protection**: `AI_DAILY_REQUEST_LIMIT=200` prevents runaway calls on free tiers. Check your usage anytime at `GET /api/health/usage` (authenticated).
- **Troubleshooting invalid keys**: If a provider returns `401`/`403` or `429`, Careerly logs the error code (without the key) in `api_usage_logs` and falls back to the secondary provider or verified local heuristics.
