const multer = require('multer');
const AppError = require('../utils/AppError');
const { env } = require('../config/env');

/**
 * Converts unknown route requests into a structured 404 AppError.
 */
function notFoundHandler(req, _res, next) {
  next(
    new AppError(
      `Route not found: ${req.method} ${req.originalUrl}`,
      404,
      'NOT_FOUND'
    )
  );
}

/**
 * Normalizes known Mongoose, JSON parsing, and operational errors into
 * consistent JSON responses without leaking internal details in production.
 */
function normalizeError(err) {
  if (err instanceof AppError) {
    return err;
  }

  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      const limitMb = Math.round((env.MAX_FILE_SIZE_BYTES / (1024 * 1024)) * 10) / 10;
      return new AppError(
        `Uploaded file exceeds the maximum allowed size of ${limitMb} MB.`,
        413,
        'FILE_TOO_LARGE'
      );
    }
    return new AppError(err.message || 'Invalid file upload request.', 400, 'UPLOAD_ERROR');
  }

  if (err.type === 'entity.parse.failed') {
    return new AppError('Invalid JSON request payload.', 400, 'INVALID_JSON');
  }

  if (err.name === 'ValidationError') {
    const messages = Object.values(err.errors || {}).map((e) => e.message);
    return new AppError(
      messages.length ? messages.join(' ') : 'Validation failed.',
      400,
      'VALIDATION_ERROR'
    );
  }

  if (err.name === 'CastError') {
    return new AppError(`Invalid value for ${err.path}.`, 400, 'INVALID_IDENTIFIER');
  }

  if (err.code === 11000) {
    return new AppError('A record with that unique value already exists.', 409, 'DUPLICATE_KEY');
  }

  return err;
}

/**
 * Centralized Express error-handling middleware.
 */
function errorHandler(err, _req, res, _next) {
  const normalized = normalizeError(err);
  const statusCode = normalized.statusCode || 500;
  const isOperational = Boolean(normalized.isOperational);
  const code = normalized.code || 'INTERNAL_ERROR';

  if (statusCode >= 500 && env.NODE_ENV !== 'test') {
    console.error('[Error]', normalized);
  }

  const message =
    isOperational || env.NODE_ENV !== 'production'
      ? normalized.message || 'Internal server error.'
      : 'Internal server error.';

  const payload = {
    success: false,
    statusCode,
    code,
    message,
  };

  if (env.NODE_ENV === 'development' && !isOperational && normalized.stack) {
    payload.stack = normalized.stack;
  }

  res.status(statusCode).json(payload);
}

module.exports = {
  notFoundHandler,
  errorHandler,
};
