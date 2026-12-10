const crypto = require('crypto');
const { env } = require('../config/env');
const AppError = require('../utils/AppError');

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function parseOrigin(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  try {
    return new URL(rawUrl).origin;
  } catch {
    return null;
  }
}

function getAllowedOrigins(req) {
  const origins = new Set();

  for (const candidate of String(env.CLIENT_URL || '').split(',')) {
    const parsed = parseOrigin(candidate.trim());
    if (parsed) {
      origins.add(parsed);
    }
  }

  const host = req.get('host');
  if (host) {
    const sameOrigin = parseOrigin(`${req.protocol}://${host}`);
    if (sameOrigin) {
      origins.add(sameOrigin);
    }
  }

  return origins;
}

/**
 * Ensures a session-bound CSRF token exists on the current session.
 */
function ensureCsrfToken(req) {
  if (!req.session) {
    throw new AppError('Session store is required for CSRF protection.', 500, 'SESSION_UNAVAILABLE');
  }

  if (!req.session.csrfToken || typeof req.session.csrfToken !== 'string') {
    req.session.csrfToken = crypto.randomBytes(32).toString('hex');
  }

  return req.session.csrfToken;
}

/**
 * Rotates the session-bound CSRF token (e.g., immediately after login session regeneration).
 */
function rotateCsrfToken(req) {
  if (!req.session) {
    throw new AppError('Session store is required for CSRF protection.', 500, 'SESSION_UNAVAILABLE');
  }

  req.session.csrfToken = crypto.randomBytes(32).toString('hex');
  return req.session.csrfToken;
}

function tokensMatch(provided, expected) {
  if (
    typeof provided !== 'string' ||
    typeof expected !== 'string' ||
    provided.length === 0 ||
    provided.length !== expected.length
  ) {
    return false;
  }

  try {
    return crypto.timingSafeEqual(Buffer.from(provided, 'utf8'), Buffer.from(expected, 'utf8'));
  } catch {
    return false;
  }
}

function validateOriginOrReferer(req) {
  const allowedOrigins = getAllowedOrigins(req);
  const originHeader = req.get('origin');
  const refererHeader = req.get('referer');

  if (originHeader) {
    const origin = parseOrigin(originHeader);
    if (!origin || !allowedOrigins.has(origin)) {
      throw new AppError('Request origin is not permitted.', 403, 'CSRF_ORIGIN_MISMATCH');
    }
    return;
  }

  if (refererHeader) {
    const refererOrigin = parseOrigin(refererHeader);
    if (!refererOrigin || !allowedOrigins.has(refererOrigin)) {
      throw new AppError('Request referer is not permitted.', 403, 'CSRF_ORIGIN_MISMATCH');
    }
    return;
  }

  if (env.NODE_ENV === 'production') {
    throw new AppError('Origin or Referer header is required.', 403, 'CSRF_ORIGIN_MISSING');
  }
}

/**
 * Enforces Origin/Referer validation and a session-bound CSRF token on all
 * state-changing requests (POST, PUT, PATCH, DELETE).
 */
function csrfProtection(req, _res, next) {
  if (SAFE_METHODS.has(req.method)) {
    return next();
  }

  try {
    validateOriginOrReferer(req);

    const headerToken = req.get('x-csrf-token');
    const sessionToken = req.session && req.session.csrfToken;

    if (!tokensMatch(headerToken, sessionToken)) {
      return next(
        new AppError('Invalid or missing CSRF token.', 403, 'CSRF_TOKEN_INVALID')
      );
    }

    return next();
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  ensureCsrfToken,
  rotateCsrfToken,
  csrfProtection,
};
