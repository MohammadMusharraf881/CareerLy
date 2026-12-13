/**
 * Vercel Node.js Serverless Function entry point wrapping the existing Express app.
 * Enforces PostgreSQL in production (SUPABASE_DB_URL required) and NEVER falls back to SQLite.
 */
import { assertProductionDbConfig } from '../server/dist/db/dbAdapter.js';
import { createApp } from '../server/dist/app.js';

assertProductionDbConfig();
const app = createApp();

export default app;
