import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';

const isServerless = Boolean(
  process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME
);

export const UPLOADS_BASE_DIR = process.env.UPLOAD_DIR
  ? path.resolve(process.env.UPLOAD_DIR)
  : isServerless
  ? path.join(os.tmpdir(), 'interntrack-uploads')
  : path.resolve(process.cwd(), 'uploads');

export const REFERENCES_DIR = path.join(UPLOADS_BASE_DIR, 'references');
export const SUBMISSIONS_DIR = path.join(UPLOADS_BASE_DIR, 'submissions');

function ensureUploadDirs() {
  for (const dir of [UPLOADS_BASE_DIR, REFERENCES_DIR, SUBMISSIONS_DIR]) {
    try {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
    } catch (err) {
      console.warn(`Could not initialize upload directory ${dir}:`, err);
    }
  }
}

ensureUploadDirs();

const ALLOWED_EXTENSIONS = new Set([
  '.pdf',
  '.docx',
  '.pptx',
  '.zip',
  '.jpg',
  '.jpeg',
  '.png',
]);

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/zip',
  'application/x-zip-compressed',
  'application/octet-stream',
  'image/jpeg',
  'image/png',
]);

function makeUploader(targetDir: string) {
  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => {
      ensureUploadDirs();
      cb(null, targetDir);
    },
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      const safeName = `${crypto.randomUUID()}${ext}`;
      cb(null, safeName);
    },
  });

  return multer({
    storage,
    limits: {
      fileSize: 15 * 1024 * 1024, // 15 MB max
    },
    fileFilter: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      if (!ALLOWED_EXTENSIONS.has(ext)) {
        cb(
          new Error(
            'Unsupported file format. Allowed formats: PDF, DOCX, PPTX, ZIP, JPG, PNG.'
          )
        );
        return;
      }
      if (file.mimetype && !ALLOWED_MIME_TYPES.has(file.mimetype)) {
        cb(new Error('Unsupported file MIME type.'));
        return;
      }
      cb(null, true);
    },
  });
}

export const referenceUpload = makeUploader(REFERENCES_DIR);
export const submissionUpload = makeUploader(SUBMISSIONS_DIR);

export function resolveSafeUploadPath(
  relativeDir: 'references' | 'submissions',
  storedFileName: string
): string | null {
  const baseDir = relativeDir === 'references' ? REFERENCES_DIR : SUBMISSIONS_DIR;
  const resolved = path.resolve(baseDir, path.basename(storedFileName));
  if (!resolved.startsWith(baseDir + path.sep)) {
    return null;
  }
  return resolved;
}
