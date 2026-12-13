import pg from 'pg';
import { getDb, closeDb as closeSqliteDb } from './database.js';
import { translateSqliteToPostgres } from './sqlTranslator.js';

const { Pool } = pg;

export interface QueryResult {
  changes: number;
}

export interface AsyncDb {
  readonly dialect: 'postgres' | 'sqlite';
  get<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T | undefined>;
  all<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T[]>;
  run(sql: string, ...params: unknown[]): Promise<QueryResult>;
  exec(sql: string): Promise<void>;
  transaction<T>(fn: (tx: AsyncDb) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

/**
 * Determines whether PostgreSQL is strictly required (never falls back to SQLite).
 */
export function isProductionPostgresRequired(): boolean {
  return (
    process.env.NODE_ENV === 'production' ||
    process.env.VERCEL === '1' ||
    process.env.DB_PROVIDER === 'postgres'
  );
}

/**
 * Validates database configuration at startup.
 * Production / Vercel deployments MUST provide SUPABASE_DB_URL and NEVER fall back to SQLite.
 */
export function assertProductionDbConfig(): 'postgres' | 'sqlite' {
  const pgUrl = (process.env.SUPABASE_DB_URL || '').trim();
  if (isProductionPostgresRequired()) {
    if (!pgUrl) {
      throw new Error(
        'Missing required SUPABASE_DB_URL in production/Vercel environment. ' +
          'Production must use Supabase PostgreSQL and will NOT fall back to local SQLite.'
      );
    }
    return 'postgres';
  }
  return pgUrl ? 'postgres' : 'sqlite';
}

class PostgresClientWrapper implements AsyncDb {
  readonly dialect = 'postgres' as const;
  constructor(private readonly client: pg.PoolClient) {}

  async get<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T | undefined> {
    const res = await this.client.query(translateSqliteToPostgres(sql), params);
    return res.rows[0] as T | undefined;
  }

  async all<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T[]> {
    const res = await this.client.query(translateSqliteToPostgres(sql), params);
    return res.rows as T[];
  }

  async run(sql: string, ...params: unknown[]): Promise<QueryResult> {
    const res = await this.client.query(translateSqliteToPostgres(sql), params);
    return { changes: res.rowCount ?? 0 };
  }

  async exec(sql: string): Promise<void> {
    await this.client.query(sql);
  }

  async transaction<T>(fn: (tx: AsyncDb) => Promise<T>): Promise<T> {
    return fn(this);
  }

  async close(): Promise<void> {
    // Pool owns lifecycle
  }
}

export class PostgresAsyncDb implements AsyncDb {
  readonly dialect = 'postgres' as const;
  private readonly pool: pg.Pool;

  constructor(connectionString: string) {
    const isLocalHost = /@(localhost|127\.0\.0\.1)(:|\/)/i.test(connectionString);
    this.pool = new Pool({
      connectionString,
      max: Number(process.env.PG_POOL_MAX || 5),
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
      ssl: isLocalHost ? false : { rejectUnauthorized: false },
    });
  }

  async get<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T | undefined> {
    // Unnamed parameterized query -> compatible with Supabase Transaction Pooler (port 6543)
    const res = await this.pool.query({ text: translateSqliteToPostgres(sql), values: params });
    return res.rows[0] as T | undefined;
  }

  async all<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T[]> {
    const res = await this.pool.query({ text: translateSqliteToPostgres(sql), values: params });
    return res.rows as T[];
  }

  async run(sql: string, ...params: unknown[]): Promise<QueryResult> {
    const res = await this.pool.query({ text: translateSqliteToPostgres(sql), values: params });
    return { changes: res.rowCount ?? 0 };
  }

  async exec(sql: string): Promise<void> {
    await this.pool.query(sql);
  }

  async transaction<T>(fn: (tx: AsyncDb) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    const wrapper = new PostgresClientWrapper(client);
    try {
      await client.query('BEGIN');
      const result = await fn(wrapper);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}

/**
 * Isolated SQLite adapter used STRICTLY in local development and automated test suites.
 * Never instantiated when isProductionPostgresRequired() is true.
 */
export class SqliteAsyncDb implements AsyncDb {
  readonly dialect = 'sqlite' as const;

  async get<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T | undefined> {
    const db = getDb();
    return db.prepare(sql).get(...(params as (string | number | null | Uint8Array)[])) as T | undefined;
  }

  async all<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T[]> {
    const db = getDb();
    return db.prepare(sql).all(...(params as (string | number | null | Uint8Array)[])) as T[];
  }

  async run(sql: string, ...params: unknown[]): Promise<QueryResult> {
    const db = getDb();
    const res = db.prepare(sql).run(...(params as (string | number | null | Uint8Array)[]));
    return { changes: Number(res.changes ?? 0) };
  }

  async exec(sql: string): Promise<void> {
    getDb().exec(sql);
  }

  async transaction<T>(fn: (tx: AsyncDb) => Promise<T>): Promise<T> {
    const db = getDb();
    db.exec('BEGIN IMMEDIATE;');
    try {
      const result = await fn(this);
      db.exec('COMMIT;');
      return result;
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }
  }

  async close(): Promise<void> {
    closeSqliteDb();
  }
}

let activeAsyncDb: AsyncDb | null = null;

export function getAsyncDb(): AsyncDb {
  if (activeAsyncDb) return activeAsyncDb;
  const mode = assertProductionDbConfig();
  if (mode === 'postgres') {
    activeAsyncDb = new PostgresAsyncDb((process.env.SUPABASE_DB_URL || '').trim());
  } else {
    activeAsyncDb = new SqliteAsyncDb();
  }
  return activeAsyncDb;
}

export async function closeAsyncDb(): Promise<void> {
  if (activeAsyncDb) {
    const inst = activeAsyncDb;
    activeAsyncDb = null;
    await inst.close();
  }
}

/** Test helper to reset singleton when switching env vars between tests. */
export function resetAsyncDbForTests(): void {
  activeAsyncDb = null;
}
