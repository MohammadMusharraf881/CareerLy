#!/usr/bin/env node
/**
 * Safe SQLite + uploaded resumes backup & restore utility for Careerly.
 * Uses Node.js built-in node:sqlite (DatabaseSync) VACUUM INTO for consistent hot backups.
 *
 * Usage:
 *   node scripts/backup-data.mjs backup [dataDir] [backupRoot]
 *   node scripts/backup-data.mjs restore <backupDir> [targetDataDir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const command = process.argv[2];

function copyDirRecursive(src, dest) {
  if (!fs.existsSync(src)) return 0;
  fs.mkdirSync(dest, { recursive: true });
  let count = 0;
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      count += copyDirRecursive(srcPath, destPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, destPath);
      count += 1;
    }
  }
  return count;
}

if (command === 'backup') {
  const dataDir = path.resolve(process.argv[3] || process.env.CAREERLY_DATA_DIR || path.join(process.cwd(), 'server', 'data'));
  const backupRoot = path.resolve(process.argv[4] || path.join(process.cwd(), 'backups'));
  const dbPath = path.join(dataDir, 'careerly.db');

  if (!fs.existsSync(dbPath)) {
    console.error(`Database not found at ${dbPath}`);
    process.exit(1);
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const destDir = path.join(backupRoot, `careerly-backup-${stamp}`);
  fs.mkdirSync(destDir, { recursive: true });

  const backupDbPath = path.join(destDir, 'careerly.db');
  const escapedDest = backupDbPath.replace(/'/g, "''");

  const db = new DatabaseSync(dbPath);
  try {
    db.exec(`VACUUM INTO '${escapedDest}';`);
  } finally {
    db.close();
  }

  const filesCopied = copyDirRecursive(path.join(dataDir, 'uploads'), path.join(destDir, 'uploads'));
  const manifest = {
    createdAt: new Date().toISOString(),
    sourceDataDir: dataDir,
    databaseBytes: fs.statSync(backupDbPath).size,
    uploadedFilesCopied: filesCopied,
  };
  fs.writeFileSync(path.join(destDir, 'manifest.json'), JSON.stringify(manifest, null, 2));

  console.log(JSON.stringify({ ok: true, backupDir: destDir, ...manifest }));
} else if (command === 'restore') {
  const backupDir = process.argv[3] ? path.resolve(process.argv[3]) : '';
  const targetDataDir = path.resolve(process.argv[4] || process.env.CAREERLY_DATA_DIR || path.join(process.cwd(), 'server', 'data'));

  if (!backupDir || !fs.existsSync(path.join(backupDir, 'careerly.db'))) {
    console.error('Usage: node scripts/backup-data.mjs restore <backupDir> [targetDataDir]');
    process.exit(1);
  }

  fs.mkdirSync(targetDataDir, { recursive: true });
  const targetDb = path.join(targetDataDir, 'careerly.db');

  // Remove stale WAL/SHM sidecars if restoring into a stopped server directory
  for (const suffix of ['-wal', '-shm']) {
    const sidecar = `${targetDb}${suffix}`;
    if (fs.existsSync(sidecar)) fs.rmSync(sidecar, { force: true });
  }

  fs.copyFileSync(path.join(backupDir, 'careerly.db'), targetDb);
  const filesRestored = copyDirRecursive(path.join(backupDir, 'uploads'), path.join(targetDataDir, 'uploads'));

  // Verify SQLite integrity after restore
  const verifyDb = new DatabaseSync(targetDb);
  let integrity = 'unknown';
  try {
    const row = verifyDb.prepare('PRAGMA integrity_check;').get();
    integrity = row?.integrity_check ?? 'unknown';
  } finally {
    verifyDb.close();
  }

  console.log(JSON.stringify({ ok: integrity === 'ok', targetDataDir, filesRestored, integrity }));
  if (integrity !== 'ok') process.exit(1);
} else {
  console.error('Usage: node scripts/backup-data.mjs <backup|restore> ...');
  process.exit(1);
}
