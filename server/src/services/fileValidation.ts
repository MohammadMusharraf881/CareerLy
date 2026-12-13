import path from 'node:path';

export const MAX_RESUME_SIZE_BYTES = 4 * 1024 * 1024; // 4 MB (fits safely inside Vercel's 4.5 MB serverless limit)

export type SupportedResumeType = 'application/pdf' | 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export interface FileValidationResult {
  valid: boolean;
  mimeType?: SupportedResumeType;
  extension?: '.pdf' | '.docx';
  error?: string;
}

export function validateResumeFile(originalFilename: string, buffer: Buffer): FileValidationResult {
  if (!originalFilename || !originalFilename.trim()) {
    return { valid: false, error: 'No filename provided.' };
  }
  if (originalFilename.includes('\0')) {
    return { valid: false, error: 'Invalid filename characters detected.' };
  }

  const safeName = path.basename(originalFilename.trim());
  const ext = path.extname(safeName).toLowerCase();

  if (ext === '.doc') {
    return {
      valid: false,
      error: 'Legacy .doc files are not supported. Please save your resume as a PDF (.pdf) or Word document (.docx).',
    };
  }

  if (ext !== '.pdf' && ext !== '.docx') {
    return {
      valid: false,
      error: `Unsupported file format "${ext || 'unknown'}". Only PDF (.pdf) and DOCX (.docx) resumes are supported.`,
    };
  }

  if (!buffer || buffer.length === 0) {
    return { valid: false, error: 'The uploaded file is empty (0 bytes).' };
  }

  if (buffer.length > MAX_RESUME_SIZE_BYTES) {
    return {
      valid: false,
      error: `File size exceeds the 4 MB limit (${(buffer.length / (1024 * 1024)).toFixed(2)} MB uploaded).`,
    };
  }

  if (ext === '.pdf') {
    const headerSlice = buffer.subarray(0, 1024).toString('latin1');
    if (!headerSlice.includes('%PDF-')) {
      return {
        valid: false,
        error: 'The uploaded file has a .pdf extension but is not a valid PDF document.',
      };
    }
    return {
      valid: true,
      mimeType: 'application/pdf',
      extension: '.pdf',
    };
  }

  // .docx validation: must be a ZIP archive (PK\x03\x04) containing word/document.xml
  const isZip =
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    buffer[2] === 0x03 &&
    buffer[3] === 0x04;

  if (!isZip || !buffer.includes('word/document.xml')) {
    return {
      valid: false,
      error: 'The uploaded file has a .docx extension but is not a valid DOCX document.',
    };
  }

  return {
    valid: true,
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    extension: '.docx',
  };
}
