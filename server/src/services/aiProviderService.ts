import crypto from 'node:crypto';
import { GoogleGenAI } from '@google/genai';
import Groq from 'groq-sdk';
import type { z } from 'zod';
import { getConfig, getIntegrationStatus, type AiProviderName } from '../config/env.js';
import { getAsyncDb } from '../db/dbAdapter.js';

export class AiUnavailableError extends Error {
  code: 'NO_API_KEY' | 'DAILY_LIMIT_REACHED' | 'RATE_LIMITED' | 'PROVIDER_ERROR' | 'INVALID_JSON';
  constructor(
    message: string,
    code: AiUnavailableError['code'] = 'PROVIDER_ERROR'
  ) {
    super(message);
    this.name = 'AiUnavailableError';
    this.code = code;
  }
}

export function sanitizeUntrustedText(text: string, maxChars = 6000): string {
  return text.slice(0, maxChars).replace(/<\/?untrusted_document>/gi, '');
}

export function redactSecrets(msg: string): string {
  const cfg = getConfig();
  let out = msg;
  for (const key of [cfg.geminiApiKey, cfg.groqApiKey, cfg.youtubeApiKey]) {
    if (key && key.length > 6) {
      out = out.split(key).join('[REDACTED]');
    }
  }
  // Scrub recognizable provider key formats even if echoed differently
  out = out.replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED]');
  out = out.replace(/gsk_[0-9A-Za-z_-]{20,}/g, '[REDACTED]');
  return out;
}

async function getTodayUsageCount(): Promise<number> {
  const db = getAsyncDb();
  const todayPrefix = new Date().toISOString().slice(0, 10);
  const row = await db.get<{ cnt: number }>(
    'SELECT COUNT(*) as cnt FROM api_usage_logs WHERE created_at LIKE ? AND success = 1',
    `${todayPrefix}%`
  );
  return Number(row?.cnt ?? 0);
}

async function logUsage(entry: {
  userId?: string;
  provider: string;
  model: string;
  feature: string;
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
  latencyMs: number;
  success: boolean;
  errorCode?: string;
}): Promise<void> {
  try {
    const db = getAsyncDb();
    await db.run(
      `INSERT INTO api_usage_logs (
        id, user_id, provider, model, feature, prompt_tokens, completion_tokens, total_tokens, latency_ms, success, error_code, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      crypto.randomUUID(),
      entry.userId ?? null,
      entry.provider,
      entry.model,
      entry.feature,
      entry.promptTokens ?? 0,
      entry.completionTokens ?? 0,
      entry.totalTokens ?? 0,
      entry.latencyMs,
      entry.success ? 1 : 0,
      entry.errorCode ?? '',
      new Date().toISOString()
    );
  } catch {
    // Non-fatal if DB is closed in a test
  }
}

export async function getApiUsageSummary(userId?: string) {
  const db = getAsyncDb();
  const cfg = getConfig();
  const todayPrefix = new Date().toISOString().slice(0, 10);

  const todayCount = await getTodayUsageCount();
  const totalRow = userId
    ? await db.get<{ calls: number; tokens: number }>(
        'SELECT COUNT(*) as calls, COALESCE(SUM(total_tokens), 0) as tokens FROM api_usage_logs WHERE user_id = ?',
        userId
      )
    : await db.get<{ calls: number; tokens: number }>(
        'SELECT COUNT(*) as calls, COALESCE(SUM(total_tokens), 0) as tokens FROM api_usage_logs'
      );

  const byFeature = userId
    ? await db.all(
        `SELECT feature, COUNT(*) as calls, COALESCE(SUM(total_tokens), 0) as tokens
         FROM api_usage_logs
         WHERE created_at LIKE ? AND user_id = ?
         GROUP BY feature`,
        `${todayPrefix}%`,
        userId
      )
    : await db.all(
        `SELECT feature, COUNT(*) as calls, COALESCE(SUM(total_tokens), 0) as tokens
         FROM api_usage_logs
         WHERE created_at LIKE ?
         GROUP BY feature`,
        `${todayPrefix}%`
      );

  return {
    todayCalls: todayCount,
    dailyLimit: cfg.aiDailyRequestLimit,
    remainingToday: Math.max(0, cfg.aiDailyRequestLimit - todayCount),
    totalCalls: Number(totalRow?.calls ?? 0),
    totalTokens: Number(totalRow?.tokens ?? 0),
    todayByFeature: byFeature,
  };
}

function getProviderOrder(): AiProviderName[] {
  const status = getIntegrationStatus();
  const order: AiProviderName[] = [];
  if (status.ai.preferredProvider === 'gemini') {
    if (status.ai.geminiConfigured) order.push('gemini');
    if (status.ai.groqConfigured) order.push('groq');
  } else {
    if (status.ai.groqConfigured) order.push('groq');
    if (status.ai.geminiConfigured) order.push('gemini');
  }
  return order;
}

function resolveModel(provider: AiProviderName): string {
  const cfg = getConfig();
  if (cfg.aiModel && cfg.aiProvider === provider) return cfg.aiModel;
  return provider === 'gemini' ? 'gemini-3.5-flash-lite' : 'openai/gpt-oss-120b';
}

async function callSingleProvider(
  provider: AiProviderName,
  options: {
    systemPrompt: string;
    userPrompt: string;
    jsonMode?: boolean;
    temperature?: number;
  }
): Promise<{
  text: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}> {
  const cfg = getConfig();
  const model = resolveModel(provider);

  if (provider === 'gemini') {
    const ai = new GoogleGenAI({ apiKey: cfg.geminiApiKey });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const response = await Promise.race([
      ai.models.generateContent({
        model,
        contents: options.userPrompt,
        config: {
          systemInstruction: options.systemPrompt,
          temperature: options.temperature ?? 0.4,
          ...(options.jsonMode ? { responseMimeType: 'application/json' } : {}),
        },
      }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Gemini request timed out')), cfg.aiTimeoutMs);
        timer.unref?.();
      }),
    ]).finally(() => {
      if (timer) clearTimeout(timer);
    });

    const usage = response.usageMetadata;
    return {
      text: response.text ?? '',
      model,
      promptTokens: usage?.promptTokenCount ?? 0,
      completionTokens: usage?.candidatesTokenCount ?? 0,
      totalTokens: usage?.totalTokenCount ?? 0,
    };
  }

  // Groq provider
  const groq = new Groq({ apiKey: cfg.groqApiKey, timeout: cfg.aiTimeoutMs });
  const completion = await groq.chat.completions.create({
    model,
    temperature: options.temperature ?? 0.4,
    messages: [
      { role: 'system', content: options.systemPrompt },
      { role: 'user', content: options.userPrompt },
    ],
    ...(options.jsonMode ? { response_format: { type: 'json_object' } } : {}),
  });

  return {
    text: completion.choices[0]?.message?.content ?? '',
    model,
    promptTokens: completion.usage?.prompt_tokens ?? 0,
    completionTokens: completion.usage?.completion_tokens ?? 0,
    totalTokens: completion.usage?.total_tokens ?? 0,
  };
}

export async function generateAiText(options: {
  userId?: string;
  feature: string;
  systemPrompt: string;
  userPrompt: string;
  temperature?: number;
}): Promise<{ text: string; provider: AiProviderName; model: string }> {
  const providers = getProviderOrder();
  if (providers.length === 0) {
    throw new AiUnavailableError(
      'No AI provider API key is configured. Add GEMINI_API_KEY or GROQ_API_KEY to .env.',
      'NO_API_KEY'
    );
  }

  const cfg = getConfig();
  if ((await getTodayUsageCount()) >= cfg.aiDailyRequestLimit) {
    throw new AiUnavailableError(
      `Daily AI request limit (${cfg.aiDailyRequestLimit}) reached to protect your free-tier quota.`,
      'DAILY_LIMIT_REACHED'
    );
  }

  let lastError: unknown = null;
  for (const provider of providers) {
    const start = Date.now();
    const model = resolveModel(provider);
    try {
      const res = await callSingleProvider(provider, {
        systemPrompt: options.systemPrompt,
        userPrompt: options.userPrompt,
        jsonMode: false,
        temperature: options.temperature,
      });
      logUsage({
        userId: options.userId,
        provider,
        model: res.model,
        feature: options.feature,
        promptTokens: res.promptTokens,
        completionTokens: res.completionTokens,
        totalTokens: res.totalTokens,
        latencyMs: Date.now() - start,
        success: true,
      });
      return { text: res.text.trim(), provider, model: res.model };
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isRateLimit = /429|quota|rate.?limit|resource_exhausted/i.test(msg);
      logUsage({
        userId: options.userId,
        provider,
        model,
        feature: options.feature,
        latencyMs: Date.now() - start,
        success: false,
        errorCode: isRateLimit ? 'RATE_LIMITED' : 'PROVIDER_ERROR',
      });
    }
  }

  const safeMsg = redactSecrets(lastError instanceof Error ? lastError.message : 'AI provider error');
  throw new AiUnavailableError(`AI request failed: ${safeMsg}`, 'PROVIDER_ERROR');
}

export async function generateStructuredAiJson<T>(options: {
  userId?: string;
  feature: string;
  systemPrompt: string;
  userPrompt: string;
  schema: z.ZodType<T>;
  temperature?: number;
}): Promise<{ data: T; provider: AiProviderName; model: string }> {
  const providers = getProviderOrder();
  if (providers.length === 0) {
    throw new AiUnavailableError(
      'No AI provider API key is configured. Add GEMINI_API_KEY or GROQ_API_KEY to .env.',
      'NO_API_KEY'
    );
  }

  const cfg = getConfig();
  if ((await getTodayUsageCount()) >= cfg.aiDailyRequestLimit) {
    throw new AiUnavailableError(
      `Daily AI request limit (${cfg.aiDailyRequestLimit}) reached to protect your free-tier quota.`,
      'DAILY_LIMIT_REACHED'
    );
  }

  let lastError: unknown = null;
  for (const provider of providers) {
    const start = Date.now();
    const model = resolveModel(provider);
    try {
      const res = await callSingleProvider(provider, {
        systemPrompt: `${options.systemPrompt}\nReturn ONLY valid JSON matching the requested schema.`,
        userPrompt: options.userPrompt,
        jsonMode: true,
        temperature: options.temperature ?? 0.3,
      });

      const cleaned = res.text
        .trim()
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/```$/i, '')
        .trim();

      const parsedJson = JSON.parse(cleaned);
      const validated = options.schema.parse(parsedJson);

      logUsage({
        userId: options.userId,
        provider,
        model: res.model,
        feature: options.feature,
        promptTokens: res.promptTokens,
        completionTokens: res.completionTokens,
        totalTokens: res.totalTokens,
        latencyMs: Date.now() - start,
        success: true,
      });

      return { data: validated, provider, model: res.model };
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      logUsage({
        userId: options.userId,
        provider,
        model,
        feature: options.feature,
        latencyMs: Date.now() - start,
        success: false,
        errorCode: /429|quota|rate/i.test(msg) ? 'RATE_LIMITED' : 'INVALID_OR_FAILED',
      });
    }
  }

  const safeMsg = redactSecrets(lastError instanceof Error ? lastError.message : 'AI JSON error');
  const isRateLimit = /429|quota|rate.?limit|resource_exhausted/i.test(safeMsg);
  const isParseOrSchema =
    lastError instanceof SyntaxError ||
    (typeof lastError === 'object' && lastError !== null && 'name' in lastError && (lastError as { name?: string }).name === 'ZodError');
  const code: AiUnavailableError['code'] = isRateLimit
    ? 'RATE_LIMITED'
    : isParseOrSchema
      ? 'INVALID_JSON'
      : 'PROVIDER_ERROR';
  throw new AiUnavailableError(`Structured AI request failed: ${safeMsg}`, code);
}
