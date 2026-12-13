import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { convertPlaceholdersToPg, translateSqliteToPostgres } from '../src/db/sqlTranslator.js';
import { assertProductionDbConfig, SqliteAsyncDb } from '../src/db/dbAdapter.js';
import { initDatabase, closeDb } from '../src/db/database.js';

describe('PostgreSQL Adapter & SQL Translation', () => {
  it('converts ? placeholders to $1..$n while preserving quoted literals', () => {
    const sql = "SELECT * FROM users WHERE email = ? AND bio != 'hello? ''world?''' AND id = ?";
    assert.equal(
      convertPlaceholdersToPg(sql),
      "SELECT * FROM users WHERE email = $1 AND bio != 'hello? ''world?''' AND id = $2"
    );
  });

  it('translates INSERT OR IGNORE into PostgreSQL ON CONFLICT DO NOTHING', () => {
    const sql = 'INSERT OR IGNORE INTO companies (id, name) VALUES (?, ?)';
    assert.equal(
      translateSqliteToPostgres(sql),
      'INSERT INTO companies (id, name) VALUES ($1, $2) ON CONFLICT DO NOTHING'
    );
  });

  it('refuses to start in production/Vercel without SUPABASE_DB_URL (never falls back to SQLite)', () => {
    const prevEnv = process.env.NODE_ENV;
    const prevVercel = process.env.VERCEL;
    const prevPg = process.env.SUPABASE_DB_URL;
    const prevProvider = process.env.DB_PROVIDER;

    try {
      delete process.env.SUPABASE_DB_URL;
      process.env.NODE_ENV = 'production';
      assert.throws(() => assertProductionDbConfig(), /SUPABASE_DB_URL/);

      process.env.NODE_ENV = 'test';
      process.env.VERCEL = '1';
      assert.throws(() => assertProductionDbConfig(), /SUPABASE_DB_URL/);

      delete process.env.VERCEL;
      process.env.DB_PROVIDER = 'postgres';
      assert.throws(() => assertProductionDbConfig(), /SUPABASE_DB_URL/);

      process.env.SUPABASE_DB_URL = 'postgresql://user:pass@localhost:6543/postgres';
      assert.equal(assertProductionDbConfig(), 'postgres');
    } finally {
      if (prevEnv !== undefined) process.env.NODE_ENV = prevEnv;
      else delete process.env.NODE_ENV;
      if (prevVercel !== undefined) process.env.VERCEL = prevVercel;
      else delete process.env.VERCEL;
      if (prevPg !== undefined) process.env.SUPABASE_DB_URL = prevPg;
      else delete process.env.SUPABASE_DB_URL;
      if (prevProvider !== undefined) process.env.DB_PROVIDER = prevProvider;
      else delete process.env.DB_PROVIDER;
    }
  });

  it('executes async CRUD and rolls back failed transactions cleanly', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'careerly-async-db-'));
    initDatabase(path.join(tmp, 'test.db'));
    const db = new SqliteAsyncDb();

    try {
      await db.run(
        `INSERT INTO users (id, full_name, email, password_hash, terms_accepted_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        'u1', 'Async User', 'async@example.com', 'salt:hash', '2026-01-01', '2026-01-01', '2026-01-01'
      );
      const found = await db.get<{ email: string }>('SELECT email FROM users WHERE id = ?', 'u1');
      assert.equal(found?.email, 'async@example.com');

      await assert.rejects(
        () =>
          db.transaction(async (tx) => {
            await tx.run(
              `INSERT INTO users (id, full_name, email, password_hash, terms_accepted_at, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?)`,
              'u2', 'Rollback User', 'rollback@example.com', 'salt:hash', '2026-01-01', '2026-01-01', '2026-01-01'
            );
            throw new Error('Force rollback');
          }),
        /Force rollback/
      );

      const ghost = await db.get('SELECT id FROM users WHERE id = ?', 'u2');
      assert.equal(ghost, undefined);
    } finally {
      closeDb();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
