import fs from 'node:fs';
import path from 'node:path';
import { getUploadsDir } from '../db/database.js';

export interface StorageProvider {
  readonly mode: 'supabase' | 'local';
  upload(userId: string, filename: string, buffer: Buffer, contentType: string): Promise<string>;
  createSignedDownloadUrl(userId: string, objectPath: string, expiresInSec?: number): Promise<string | null>;
  remove(userId: string, objectPath: string): Promise<void>;
}

function assertUserScopedPath(userId: string, filename: string): string {
  const safeUser = path.basename(userId);
  const safeFile = path.basename(filename);
  if (!safeUser || !safeFile || safeUser === '.' || safeUser === '..' || safeFile === '.' || safeFile === '..') {
    throw new Error('Invalid storage path segment.');
  }
  return `${safeUser}/${safeFile}`;
}

/**
 * Supabase Storage REST provider (no extra SDK dependency required).
 * Uses backend-only SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY against private bucket.
 */
class SupabaseStorageProvider implements StorageProvider {
  readonly mode = 'supabase' as const;
  constructor(
    private readonly supabaseUrl: string,
    private readonly serviceRoleKey: string,
    private readonly bucket: string
  ) {}

  private get headers() {
    return {
      Authorization: `Bearer ${this.serviceRoleKey}`,
      apikey: this.serviceRoleKey,
    };
  }

  async upload(userId: string, filename: string, buffer: Buffer, contentType: string): Promise<string> {
    const objectPath = assertUserScopedPath(userId, filename);
    const url = `${this.supabaseUrl.replace(/\/$/, '')}/storage/v1/object/${encodeURIComponent(this.bucket)}/${objectPath}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        ...this.headers,
        'Content-Type': contentType,
        'x-upsert': 'true',
      },
      body: new Uint8Array(buffer),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      throw new Error(`Supabase Storage upload failed (HTTP ${res.status}).`);
    }
    return objectPath;
  }

  async createSignedDownloadUrl(
    userId: string,
    objectPath: string,
    expiresInSec = 300
  ): Promise<string | null> {
    const expectedPrefix = `${path.basename(userId)}/`;
    if (!objectPath.startsWith(expectedPrefix)) {
      throw new Error('Cross-user storage access denied.');
    }
    const url = `${this.supabaseUrl.replace(/\/$/, '')}/storage/v1/object/sign/${encodeURIComponent(this.bucket)}/${objectPath}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { ...this.headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ expiresIn: expiresInSec }),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { signedURL?: string };
    if (!data.signedURL) return null;
    return `${this.supabaseUrl.replace(/\/$/, '')}/storage/v1${data.signedURL}`;
  }

  async remove(userId: string, objectPath: string): Promise<void> {
    const expectedPrefix = `${path.basename(userId)}/`;
    if (!objectPath.startsWith(expectedPrefix)) {
      throw new Error('Cross-user storage deletion denied.');
    }
    const url = `${this.supabaseUrl.replace(/\/$/, '')}/storage/v1/object/${encodeURIComponent(this.bucket)}/${objectPath}`;
    const res = await fetch(url, {
      method: 'DELETE',
      headers: this.headers,
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok && res.status !== 404) {
      throw new Error(`Supabase Storage delete failed (HTTP ${res.status}).`);
    }
  }
}

/**
 * Safe local filesystem provider used in local dev and automated test suites.
 */
class LocalStorageProvider implements StorageProvider {
  readonly mode = 'local' as const;

  private resolveSafe(userId: string, objectPath: string): string {
    const root = path.resolve(getUploadsDir());
    const userDir = path.resolve(root, path.basename(userId));
    const file = path.resolve(userDir, path.basename(objectPath));
    if (!file.startsWith(`${userDir}${path.sep}`) || !userDir.startsWith(`${root}${path.sep}`)) {
      throw new Error('Invalid local storage path.');
    }
    return file;
  }

  async upload(userId: string, filename: string, buffer: Buffer): Promise<string> {
    const objectPath = assertUserScopedPath(userId, filename);
    const fullPath = this.resolveSafe(userId, filename);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, buffer);
    return objectPath;
  }

  async createSignedDownloadUrl(): Promise<string | null> {
    return null;
  }

  async remove(userId: string, objectPath: string): Promise<void> {
    const fullPath = this.resolveSafe(userId, objectPath);
    if (fs.existsSync(fullPath)) {
      fs.rmSync(fullPath, { force: true });
    }
  }
}

export function getStorageProvider(): StorageProvider {
  const supabaseUrl = (process.env.SUPABASE_URL || '').trim();
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const bucket = (process.env.SUPABASE_STORAGE_BUCKET || 'careerly-resumes').trim();

  if (supabaseUrl && serviceRoleKey) {
    return new SupabaseStorageProvider(supabaseUrl, serviceRoleKey, bucket);
  }
  if (process.env.NODE_ENV === 'production' || process.env.VERCEL === '1') {
    throw new Error(
      'Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in production/Vercel environment. ' +
        'Local filesystem storage is unavailable on serverless platforms.'
    );
  }
  return new LocalStorageProvider();
}
