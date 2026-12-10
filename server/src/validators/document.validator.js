const crypto = require('crypto');
const path = require('path');
const AppError = require('../utils/AppError');

const SUPPORTED_FORMATS = {
  '.pdf': {
    ext: '.pdf',
    mimeType: 'application/pdf',
  },
  '.docx': {
    ext: '.docx',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  },
  '.txt': {
    ext: '.txt',
    mimeType: 'text/plain',
  },
  '.png': {
    ext: '.png',
    mimeType: 'image/png',
  },
};

const PDF_MAGIC = Buffer.from('%PDF-', 'ascii');
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const ZIP_MAGIC = Buffer.from([0x50, 0x4b, 0x03, 0x04]);

const DISALLOWED_BINARY_PREFIXES = [
  Buffer.from([0x4d, 0x5a]), // PE/MZ executable
  Buffer.from([0x7f, 0x45, 0x4c, 0x46]), // ELF binary
  Buffer.from([0xff, 0xd8, 0xff]), // JPEG
  Buffer.from('GIF8', 'ascii'), // GIF
];

/**
 * Sanitizes a client-provided filename purely for safe metadata display.
 * Never used for storage paths or GridFS object names.
 */
function sanitizeOriginalName(rawName, fallbackExt) {
  const baseName = path.basename(String(rawName || '')).replace(/[\x00-\x1f\x7f/\\]/g, '').trim();
  const safe = baseName && baseName !== '.' && baseName !== '..' ? baseName : `document${fallbackExt}`;
  return safe.slice(0, 255);
}

/**
 * Generates an unpredictable server-side stored filename.
 */
function generateStoredFilename(canonicalExt) {
  return `${crypto.randomUUID()}${canonicalExt}`;
}

/**
 * Checks whether a buffer contains valid UTF-8 plain text without NUL bytes,
 * binary magic headers, or non-whitespace control characters.
 */
function isValidPlainTextBuffer(buffer) {
  for (const prefix of DISALLOWED_BINARY_PREFIXES) {
    if (buffer.length >= prefix.length && buffer.subarray(0, prefix.length).equals(prefix)) {
      return false;
    }
  }

  for (let i = 0; i < buffer.length; i += 1) {
    const byte = buffer[i];
    if (byte === 0x00) {
      return false;
    }
    // Reject ASCII control characters except tab (0x09), LF (0x0A), CR (0x0D)
    if (byte < 0x20 && byte !== 0x09 && byte !== 0x0a && byte !== 0x0d) {
      return false;
    }
  }

  try {
    const decoder = new TextDecoder('utf-8', { fatal: true });
    decoder.decode(buffer);
    return true;
  } catch {
    return false;
  }
}

/**
 * Detects and verifies actual document format from file bytes rather than
 * trusting client-supplied MIME types or extensions.
 */
function detectFileFormat(buffer, claimedExt) {
  if (buffer.length >= PDF_MAGIC.length && buffer.subarray(0, PDF_MAGIC.length).equals(PDF_MAGIC)) {
    return SUPPORTED_FORMATS['.pdf'];
  }

  if (buffer.length >= PNG_MAGIC.length && buffer.subarray(0, PNG_MAGIC.length).equals(PNG_MAGIC)) {
    return SUPPORTED_FORMATS['.png'];
  }

  if (buffer.length >= ZIP_MAGIC.length && buffer.subarray(0, ZIP_MAGIC.length).equals(ZIP_MAGIC)) {
    // Verify OOXML Word structure markers in the ZIP container
    const hasContentTypes = buffer.includes('[Content_Types].xml');
    const hasWordFolder = buffer.includes('word/');
    if (hasContentTypes && hasWordFolder) {
      return SUPPORTED_FORMATS['.docx'];
    }
    return null;
  }

  if (claimedExt === '.txt' && isValidPlainTextBuffer(buffer)) {
    return SUPPORTED_FORMATS['.txt'];
  }

  return null;
}

/**
 * Validates an uploaded Multer file object against size, extension, and actual byte content.
 */
function validateUploadedDocument(file, maxBytes) {
  if (!file || !Buffer.isBuffer(file.buffer)) {
    throw new AppError('No document file was provided.', 400, 'FILE_REQUIRED');
  }

  if (file.buffer.length === 0 || file.size === 0) {
    throw new AppError('Uploaded document cannot be empty.', 400, 'EMPTY_FILE');
  }

  if (file.buffer.length > maxBytes) {
    const limitMb = Math.round((maxBytes / (1024 * 1024)) * 10) / 10;
    throw new AppError(
      `Uploaded file exceeds the maximum allowed size of ${limitMb} MB.`,
      413,
      'FILE_TOO_LARGE'
    );
  }

  const claimedExt = path.extname(String(file.originalname || '')).toLowerCase();
  if (!SUPPORTED_FORMATS[claimedExt]) {
    throw new AppError(
      'Unsupported file format. Allowed formats: PDF, DOCX, TXT, and PNG.',
      400,
      'UNSUPPORTED_FILE_TYPE'
    );
  }

  const detected = detectFileFormat(file.buffer, claimedExt);
  if (!detected || detected.ext !== claimedExt) {
    throw new AppError(
      'File content does not match an allowed document format (PDF, DOCX, TXT, PNG).',
      400,
      'UNSUPPORTED_FILE_TYPE'
    );
  }

  return {
    originalName: sanitizeOriginalName(file.originalname, detected.ext),
    ext: detected.ext,
    mimeType: detected.mimeType,
    fileSize: file.buffer.length,
    buffer: file.buffer,
  };
}

module.exports = {
  SUPPORTED_FORMATS,
  validateUploadedDocument,
  generateStoredFilename,
  sanitizeOriginalName,
};
