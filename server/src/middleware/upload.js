const path = require('path');
const multer = require('multer');
const { env } = require('../config/env');
const { SUPPORTED_FORMATS } = require('../validators/document.validator');
const AppError = require('../utils/AppError');

/**
 * Creates a memory-only Multer upload middleware enforcing the configured
 * maximum file size and an initial extension allowlist before buffering.
 * Actual file content is verified separately via magic-byte inspection.
 */
function createUploadMiddleware(maxFileSizeBytes = env.MAX_FILE_SIZE_BYTES) {
  return multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: maxFileSizeBytes,
      files: 1,
    },
    fileFilter: (_req, file, cb) => {
      const ext = path.extname(String(file.originalname || '')).toLowerCase();
      if (!SUPPORTED_FORMATS[ext]) {
        return cb(
          new AppError(
            'Unsupported file format. Allowed formats: PDF, DOCX, TXT, and PNG.',
            400,
            'UNSUPPORTED_FILE_TYPE'
          )
        );
      }
      return cb(null, true);
    },
  });
}

module.exports = {
  createUploadMiddleware,
};
