import crypto from 'node:crypto';
import path from 'node:path';
import { getAsyncDb } from '../db/dbAdapter.js';
import { getStorageProvider } from './storageService.js';
import type { CareerProfileData, ResumeMetadata, ResumeProcessingStatus } from '../types/index.js';
import { validateResumeFile } from './fileValidation.js';
import { extractResumeProfile, ResumeExtractionError } from './resumeExtractor.js';
import { invalidateCareerSnapshotAsync } from './snapshotInvalidation.js';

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

export async function getActiveResumeAsync(userId: string): Promise<ResumeMetadata | null> {
  const db = getAsyncDb();
  const row = await db.get<{
    id: string;
    user_id: string;
    original_filename: string;
    file_size: number;
    mime_type: string;
    upload_date: string;
    processing_status: string;
    error_message: string | null;
    is_active: number;
  }>(
    `SELECT id, user_id, original_filename, file_size, mime_type, upload_date, processing_status, error_message, is_active
     FROM resumes
     WHERE user_id = ? AND is_active = 1
     ORDER BY upload_date DESC
     LIMIT 1`,
    userId
  );

  return row ? mapResumeRow(row) : null;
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

  const storage = getStorageProvider();
  const resumeId = crypto.randomUUID();
  const storedFilename = `${resumeId}${validation.extension}`;
  const storedObjectPath = await storage.upload(userId, storedFilename, buffer, validation.mimeType);

  let extraction;
  try {
    extraction = await extractResumeProfile(buffer, validation.mimeType);
  } catch (err) {
    // Clean up failed file and preserve any existing active resume and confirmed profile
    await storage.remove(userId, storedObjectPath).catch(() => {});
    const message =
      err instanceof ResumeExtractionError
        ? err.message
        : 'Failed to process resume content. Please try another file.';
    throw new ResumeServiceError(message, 422, 'processing_failed');
  }

  const db = getAsyncDb();
  const now = new Date().toISOString();

  // Safely capture previous active files, commit DB swap atomically, then delete old files
  const previousActives = await db.all<{ id: string; stored_filename: string }>(
    'SELECT id, stored_filename FROM resumes WHERE user_id = ? AND is_active = 1',
    userId
  );

  const status: ResumeProcessingStatus = 'review_required';
  try {
    await db.transaction(async (tx) => {
      await tx.run('UPDATE resumes SET is_active = 0 WHERE user_id = ? AND is_active = 1', userId);

      await tx.run(
        `INSERT INTO resumes (id, user_id, original_filename, stored_filename, file_size, mime_type, upload_date, processing_status, error_message, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, 1)`,
        resumeId,
        userId,
        path.basename(originalFilename),
        storedFilename,
        buffer.length,
        validation.mimeType!,
        now,
        status
      );

      await tx.run(
        `INSERT INTO resume_extractions (id, resume_id, user_id, raw_text, extracted_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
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
    });
  } catch (err) {
    await storage.remove(userId, storedObjectPath).catch(() => {});
    throw err;
  }

  for (const prev of previousActives) {
    await storage.remove(userId, `${path.basename(userId)}/${path.basename(prev.stored_filename)}`).catch(() => {});
  }

  await invalidateCareerSnapshotAsync(userId, 'resume_uploaded');

  const resume = (await getActiveResumeAsync(userId))!;
  return {
    resume,
    extractedProfile: extraction.profile,
    warnings: extraction.warnings,
  };
}

export async function getActiveResumeExtraction(userId: string): Promise<{
  resume: ResumeMetadata;
  extractedProfile: CareerProfileData;
  warnings: string[];
} | null> {
  const resume = await getActiveResumeAsync(userId);
  if (!resume) return null;

  const db = getAsyncDb();
  const row = await db.get<{ extracted_json: string }>(
    'SELECT extracted_json FROM resume_extractions WHERE resume_id = ? AND user_id = ?',
    resume.id,
    userId
  );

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

export async function removeActiveResume(userId: string): Promise<boolean> {
  const db = getAsyncDb();
  const actives = await db.all<{ id: string; stored_filename: string }>(
    'SELECT id, stored_filename FROM resumes WHERE user_id = ? AND is_active = 1',
    userId
  );

  if (actives.length === 0) return false;

  await db.run('DELETE FROM resumes WHERE user_id = ? AND is_active = 1', userId);

  const storage = getStorageProvider();
  for (const item of actives) {
    await storage.remove(userId, `${path.basename(userId)}/${path.basename(item.stored_filename)}`).catch(() => {});
  }
  await invalidateCareerSnapshotAsync(userId, 'resume_removed');
  return true;
}
