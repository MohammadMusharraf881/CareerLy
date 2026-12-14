import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';

describe('Vercel ESM Serverless Entry Point', () => {
  it('declares "type": "module" consistently across root, client, and server packages', () => {
    const rootPkg = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), '../package.json'), 'utf8'));
    const clientPkg = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), '../client/package.json'), 'utf8'));
    const serverPkg = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf8'));

    assert.equal(rootPkg.type, 'module', 'root package.json must be ESM to prevent ERR_REQUIRE_ESM on Vercel');
    assert.equal(clientPkg.type, 'module');
    assert.equal(serverPkg.type, 'module');
  });

  it('loads api/index.ts as ESM without ERR_REQUIRE_ESM and serves /api/health', async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevVercel = process.env.VERCEL;
    const prevDbProvider = process.env.DB_PROVIDER;
    const prevDbUrl = process.env.SUPABASE_DB_URL;

    process.env.NODE_ENV = 'test';
    delete process.env.VERCEL;
    delete process.env.DB_PROVIDER;

    try {
      const mod = await import('../../api/index.ts');
      assert.equal(typeof mod.default, 'function', 'Vercel handler must export a default function');

      const server = http.createServer(mod.default);
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
      const address = server.address();
      assert.ok(address && typeof address === 'object');

      try {
        const res = await fetch(`http://127.0.0.1:${address.port}/api/health`);
        assert.equal(res.status, 200);
        const body = (await res.json()) as { status?: string; service?: string };
        assert.equal(body.status, 'ok');
        assert.equal(body.service, 'careerly-api');
      } finally {
        await new Promise<void>((resolve, reject) =>
          server.close((err) => (err ? reject(err) : resolve()))
        );
      }
    } finally {
      if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = prevNodeEnv;
      if (prevVercel === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = prevVercel;
      if (prevDbProvider === undefined) delete process.env.DB_PROVIDER;
      else process.env.DB_PROVIDER = prevDbProvider;
      if (prevDbUrl === undefined) delete process.env.SUPABASE_DB_URL;
      else process.env.SUPABASE_DB_URL = prevDbUrl;
    }
  });
});
