import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';

// Load .env from workspace root or server directory without overwriting existing process.env
const rootEnv = path.resolve(process.cwd(), '../.env');
const localEnv = path.resolve(process.cwd(), '.env');
if (fs.existsSync(localEnv)) {
  dotenv.config({ path: localEnv });
} else if (fs.existsSync(rootEnv)) {
  dotenv.config({ path: rootEnv });
} else {
  dotenv.config();
}

export type AiProviderName = 'gemini' | 'groq';

export interface AppConfig {
  port: number;
  clientOrigin: string;
  aiProvider: AiProviderName;
  aiModel: string;
  geminiApiKey: string;
  groqApiKey: string;
  youtubeApiKey: string;
  adzunaAppId: string;
  adzunaAppKey: string;
  joobleApiKey: string;
  aiDailyRequestLimit: number;
  aiTimeoutMs: number;
}

export function getConfig(): AppConfig {
  const rawProvider = (process.env.AI_PROVIDER || 'gemini').trim().toLowerCase();
  const aiProvider: AiProviderName = rawProvider === 'groq' ? 'groq' : 'gemini';

  return {
    port: Number(process.env.PORT || 4000),
    clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
    aiProvider,
    aiModel: (process.env.AI_MODEL || '').trim(),
    geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
    groqApiKey: (process.env.GROQ_API_KEY || '').trim(),
    youtubeApiKey: (process.env.YOUTUBE_API_KEY || '').trim(),
    adzunaAppId: (process.env.ADZUNA_APP_ID || '').trim(),
    adzunaAppKey: (process.env.ADZUNA_APP_KEY || '').trim(),
    joobleApiKey: (process.env.JOOBLE_API_KEY || '').trim(),
    aiDailyRequestLimit: Math.max(10, Number(process.env.AI_DAILY_REQUEST_LIMIT || 200)),
    aiTimeoutMs: Math.max(5000, Number(process.env.AI_TIMEOUT_MS || 20000)),
  };
}

/**
 * Returns safe, secret-free integration availability status for health checks and UI banners.
 */
export function getIntegrationStatus() {
  const cfg = getConfig();
  const geminiConfigured = cfg.geminiApiKey.length > 0;
  const groqConfigured = cfg.groqApiKey.length > 0;
  const youtubeConfigured = cfg.youtubeApiKey.length > 0;
  const adzunaConfigured = cfg.adzunaAppId.length > 0 && cfg.adzunaAppKey.length > 0;
  const joobleConfigured = cfg.joobleApiKey.length > 0;
  const himalayasKeyConfigured = Boolean((process.env.HIMALAYAS_API_KEY || '').trim());
  const supabaseConfigured =
    Boolean((process.env.SUPABASE_URL || '').trim()) &&
    Boolean((process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim());
  const anyAiConfigured = geminiConfigured || groqConfigured;

  const activeProvider: AiProviderName | null =
    cfg.aiProvider === 'gemini'
      ? geminiConfigured
        ? 'gemini'
        : groqConfigured
          ? 'groq'
          : null
      : groqConfigured
        ? 'groq'
        : geminiConfigured
          ? 'gemini'
          : null;

  return {
    ai: {
      configured: anyAiConfigured,
      preferredProvider: cfg.aiProvider,
      activeProvider,
      geminiConfigured,
      groqConfigured,
      dailyRequestLimit: cfg.aiDailyRequestLimit,
    },
    integrations: {
      youtubeConfigured,
      youth4workPublicApi: true,
      himalayasPublicApi: true,
      himalayasKeyConfigured,
      greenhousePublicBoards: true,
      leverPublicBoards: true,
      supabaseStorageConfigured: supabaseConfigured,
      adzunaIndiaConfigured: adzunaConfigured,
      joobleIndiaConfigured: joobleConfigured,
      remotivePublicApi: true,
      arbeitnowPublicApi: true,
      browserSpeechApi: true,
    },
    missingRequired: anyAiConfigured ? [] : ['GEMINI_API_KEY or GROQ_API_KEY'],
    missingOptional: [
      ...(youtubeConfigured ? [] : ['YOUTUBE_API_KEY']),
      ...(himalayasKeyConfigured ? [] : ['HIMALAYAS_API_KEY (optional higher limit)']),
      ...(supabaseConfigured ? [] : ['SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY (cloud storage)']),
    ],
  };
}
