import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getDb, getUploadsDir } from '../db/database.js';
import type { CareerProfileData, ResumeMetadata, ResumeProcessingStatus } from '../types/index.js';
import { validateResumeFile } from './fileValidation.js';
import { extractResumeProfile, ResumeExtractionError } from './resumeExtractor.js';
import { invalidateCareerSnapshot } from './snapshotInvalidation.js';

export class ResumeServiceError extends Error {
  statusCode: number;
  stage: 'upload_failed' | 'processing_failed';
  constructor(
    message: string,
    statusCode = 400,
    stage: 'upload_failed' | 'processing_failed' = 'upload_failed'
  ) {
    super(message);
    this.statusCode = statusCode;
    this.stage = stage;
  }
}

function mapResumeRow(row: {
  id: string;
  user_id: string;
  original_filename: string;
  file_size: number;
  mime_type: string;
  upload_date: string;
  processing_status: string;
  error_message: string | null;
  is_active: number;
}): ResumeMetadata {
  return {
    id: row.id,
    userId: row.user_id,
    originalFilename: row.original_filename,
    fileSize: row.file_size,
    mimeType: row.mime_type,
    uploadDate: row.upload_date,
    processingStatus: row.processing_status as ResumeProcessingStatus,
    errorMessage: row.error_message,
    isActive: row.is_active === 1,
  };
}

export function getActiveResume(userId: string): ResumeMetadata | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT id, user_id, original_filename, file_size, mime_type, upload_date, processing_status, error_message, is_active
       FROM resumes
       WHERE user_id = ? AND is_active = 1
       ORDER BY upload_date DESC
       LIMIT 1`
    )
    .get(userId) as
    | {
        id: string;
        user_id: string;
        original_filename: string;
        file_size: number;
        mime_type: string;
        upload_date: string;
        processing_status: string;
        error_message: string | null;
        is_active: number;
      }
    | undefined;

  return row ? mapResumeRow(row) : null;
}

function resolveContainedPath(baseDir: string, entryName: string): string {
  const root = path.resolve(baseDir);
  const resolved = path.resolve(root, path.basename(entryName));
  if (!resolved.startsWith(`${root}${path.sep}`)) {
    throw new ResumeServiceError('Invalid storage path.', 400, 'upload_failed');
  }
  return resolved;
}

export async function uploadAndProcessResume(
  userId: string,
  originalFilename: string,
  buffer: Buffer
): Promise<{
  resume: ResumeMetadata;
  extractedProfile: CareerProfileData;
  warnings: string[];
}> {
  const validation = validateResumeFile(originalFilename, buffer);
  if (!validation.valid || !validation.mimeType || !validation.extension) {
    throw new ResumeServiceError(validation.error || 'Invalid resume file.', 400, 'upload_failed');
  }

  const uploadsRoot = path.resolve(getUploadsDir());
  const userUploadDir = path.resolve(uploadsRoot, path.basename(userId));
  if (!userUploadDir.startsWith(`${uploadsRoot}${path.sep}`)) {
    throw new ResumeServiceError('Invalid upload directory.', 400, 'upload_failed');
  }
  fs.mkdirSync(userUploadDir, { recursive: true });

  const resumeId = crypto.randomUUID();
  const storedFilename = `${resumeId}${validation.extension}`;
  const storedPath = resolveContainedPath(userUploadDir, storedFilename);

  // Write file privately
  fs.writeFileSync(storedPath, buffer);

  let extraction;
  try {
    extraction = await extractResumeProfile(buffer, validation.mimeType);
  } catch (err) {
    // Clean up failed file and preserve any existing active resume and confirmed profile
    if (fs.existsSync(storedPath)) {
      fs.rmSync(storedPath, { force: true });
    }
    const message =
      err instanceof ResumeExtractionError
        ? err.message
        : 'Failed to process resume content. Please try another file.';
    throw new ResumeServiceError(message, 422, 'processing_failed');
  }

  const db = getDb();
  const now = new Date().toISOString();

  // Safely capture previous active files, commit DB swap atomically, then delete old files
  const previousActives = db
    .prepare('SELECT id, stored_filename FROM resumes WHERE user_id = ? AND is_active = 1')
    .all(userId) as Array<{ id: string; stored_filename: string }>;

  const status: ResumeProcessingStatus = 'review_required';
  db.exec('BEGIN IMMEDIATE;');
  try {
    db.prepare('UPDATE resumes SET is_active = 0 WHERE user_id = ? AND is_active = 1').run(userId);

    db.prepare(
      `INSERT INTO resumes (id, user_id, original_filename, stored_filename, file_size, mime_type, upload_date, processing_status, error_message, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, 1)`
    ).run(
      resumeId,
      userId,
      path.basename(originalFilename),
      storedFilename,
      buffer.length,
      validation.mimeType,
      now,
      status
    );

    db.prepare(
      `INSERT INTO resume_extractions (id, resume_id, user_id, raw_text, extracted_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(
      crypto.randomUUID(),
      resumeId,
      userId,
      extraction.rawText,
      JSON.stringify({
        profile: extraction.profile,
        warnings: extraction.warnings,
      }),
      now
    );

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    if (fs.existsSync(storedPath)) {
      fs.rmSync(storedPath, { force: true });
    }
    throw err;
  }

  for (const prev of previousActives) {
    const prevPath = resolveContainedPath(userUploadDir, prev.stored_filename);
    if (fs.existsSync(prevPath)) {
      fs.rmSync(prevPath, { force: true });
    }
  }

  invalidateCareerSnapshot(userId, 'resume_uploaded');

  const resume = getActiveResume(userId)!;
  return {
    resume,
    extractedProfile: extraction.profile,
    warnings: extraction.warnings,
  };
}

export function getActiveResumeExtraction(userId: string): {
  resume: ResumeMetadata;
  extractedProfile: CareerProfileData;
  warnings: string[];
} | null {
  const resume = getActiveResume(userId);
  if (!resume) return null;

  const db = getDb();
  const row = db
    .prepare('SELECT extracted_json FROM resume_extractions WHERE resume_id = ? AND user_id = ?')
    .get(resume.id, userId) as { extracted_json: string } | undefined;

  if (!row) return null;

  const parsed = JSON.parse(row.extracted_json) as {
    profile: CareerProfileData;
    warnings: string[];
  };

  return {
    resume,
    extractedProfile: parsed.profile,
    warnings: parsed.warnings ?? [],
  };
}

export function removeActiveResume(userId: string): boolean {
  const db = getDb();
  const actives = db
    .prepare('SELECT id, stored_filename FROM resumes WHERE user_id = ? AND is_active = 1')
    .all(userId) as Array<{ id: string; stored_filename: string }>;

  if (actives.length === 0) return false;

  const uploadsRoot = path.resolve(getUploadsDir());
  const userUploadDir = path.resolve(uploadsRoot, path.basename(userId));

  db.prepare('DELETE FROM resumes WHERE user_id = ? AND is_active = 1').run(userId);
  if (userUploadDir.startsWith(`${uploadsRoot}${path.sep}`)) {
    for (const item of actives) {
      const filePath = resolveContainedPath(userUploadDir, item.stored_filename);
      if (fs.existsSync(filePath)) {
        fs.rmSync(filePath, { force: true });
      }
    }
  }
  invalidateCareerSnapshot(userId, 'resume_removed');
  return true;
}
