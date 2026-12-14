/**
 * Vercel Node.js Serverless Function entry point (ESM) wrapping the existing Express app.
 * Enforces PostgreSQL in production (SUPABASE_DB_URL required) and NEVER falls back to SQLite.
 * Reuses a single initialized Express app instance across warm serverless invocations.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { assertProductionDbConfig } from '../server/dist/db/dbAdapter.js';
import { createApp } from '../server/dist/app.js';

let cachedApp: ReturnType<typeof createApp> | null = null;

function getApp() {
  if (!cachedApp) {
    assertProductionDbConfig();
    cachedApp = createApp();
  }
  return cachedApp;
}

export default function handler(req: IncomingMessage, res: ServerResponse) {
  const app = getApp();
  return app(req, res);
}
