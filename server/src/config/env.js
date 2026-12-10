const crypto = require('crypto');
const dotenv = require('dotenv');

dotenv.config({ quiet: true });

const NODE_ENV = process.env.NODE_ENV || 'development';
let ephemeralTestSecret = null;
let ephemeralTestAuditSecret = null;

/**
 * Returns the session signing secret without ever falling back to a hardcoded value.
 * In test mode only, generates an ephemeral per-process random secret if unset.
 */
function getSessionSecret() {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length > 0) {
    return process.env.SESSION_SECRET.trim();
  }

  if (NODE_ENV === 'test') {
    if (!ephemeralTestSecret) {
      ephemeralTestSecret = crypto.randomBytes(32).toString('hex');
    }
    return ephemeralTestSecret;
  }

  throw new Error(
    'SESSION_SECRET is required. Copy server/.env.example to server/.env and set a strong secret.'
  );
}

/**
 * Returns the HMAC-SHA256 secret used for tamper-evident audit log chaining.
 * Never falls back to a hardcoded secret. In test mode only, generates an
 * ephemeral per-process random secret if unset.
 */
function getAuditHmacSecret() {
  if (process.env.AUDIT_HMAC_SECRET && process.env.AUDIT_HMAC_SECRET.trim().length > 0) {
    return process.env.AUDIT_HMAC_SECRET.trim();
  }

  if (NODE_ENV === 'test') {
    if (!ephemeralTestAuditSecret) {
      ephemeralTestAuditSecret = crypto.randomBytes(32).toString('hex');
    }
    return ephemeralTestAuditSecret;
  }

  throw new Error(
    'AUDIT_HMAC_SECRET is required. Copy server/.env.example to server/.env and set a strong secret.'
  );
}

/**
 * Validates required runtime environment variables before booting the server.
 */
function validateEnv() {
  const missing = [];

  if (!process.env.MONGODB_URI || !process.env.MONGODB_URI.trim()) {
    missing.push('MONGODB_URI');
  }
  if (!process.env.SESSION_SECRET || !process.env.SESSION_SECRET.trim()) {
    missing.push('SESSION_SECRET');
  }
  if (!process.env.AUDIT_HMAC_SECRET || !process.env.AUDIT_HMAC_SECRET.trim()) {
    missing.push('AUDIT_HMAC_SECRET');
  }

  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variable(s): ${missing.join(', ')}. ` +
        'Copy server/.env.example to server/.env and populate all required values.'
    );
  }

  if (process.env.SESSION_SECRET.trim().length < 32) {
    throw new Error('SESSION_SECRET must be at least 32 characters long.');
  }

  if (process.env.AUDIT_HMAC_SECRET.trim().length < 32) {
    throw new Error('AUDIT_HMAC_SECRET must be at least 32 characters long.');
  }
}

function parseTrustProxy(rawValue) {
  if (!rawValue) return false;
  const trimmed = String(rawValue).trim();
  if (!trimmed || trimmed.toLowerCase() === 'false') return false;
  if (trimmed.toLowerCase() === 'true') return true;
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  return trimmed;
}

const env = {
  NODE_ENV,
  PORT: Number(process.env.PORT) || 5000,
  MONGODB_URI: process.env.MONGODB_URI ? process.env.MONGODB_URI.trim() : '',
  CLIENT_URL: process.env.CLIENT_URL || 'http://localhost:5173',
  SESSION_COOKIE_NAME: process.env.SESSION_COOKIE_NAME || 'trustvault.sid',
  SESSION_TTL_SECONDS: Number(process.env.SESSION_TTL_SECONDS) || 86400,
  GRIDFS_BUCKET_NAME: process.env.GRIDFS_BUCKET_NAME || 'documents',
  BCRYPT_SALT_ROUNDS: Math.max(10, Number(process.env.BCRYPT_SALT_ROUNDS) || 12),
  LOGIN_RATE_LIMIT_WINDOW_MS: Number(process.env.LOGIN_RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
  LOGIN_RATE_LIMIT_MAX: Number(process.env.LOGIN_RATE_LIMIT_MAX) || 10,
  REGISTER_RATE_LIMIT_MAX: Number(process.env.REGISTER_RATE_LIMIT_MAX) || 20,
  MAX_FILE_SIZE_BYTES: Number(process.env.MAX_FILE_SIZE_BYTES) || 10 * 1024 * 1024,
  TRUST_PROXY: parseTrustProxy(process.env.TRUST_PROXY),
  SERVE_CLIENT: String(process.env.SERVE_CLIENT || '').toLowerCase() === 'true',
};

module.exports = {
  env,
  getSessionSecret,
  getAuditHmacSecret,
  validateEnv,
};
