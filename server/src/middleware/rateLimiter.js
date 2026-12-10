const rateLimit = require('express-rate-limit');
const { env } = require('../config/env');

/**
 * Creates a rate limiter for login attempts to mitigate brute-force attacks.
 */
function createLoginRateLimiter(options = {}) {
  return rateLimit({
    windowMs: options.windowMs || env.LOGIN_RATE_LIMIT_WINDOW_MS,
    limit: options.limit || env.LOGIN_RATE_LIMIT_MAX,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({
        success: false,
        statusCode: 429,
        code: 'RATE_LIMITED',
        message: 'Too many login attempts. Please try again later.',
      });
    },
  });
}

/**
 * Creates a rate limiter for account registration attempts.
 */
function createRegisterRateLimiter(options = {}) {
  return rateLimit({
    windowMs: options.windowMs || env.LOGIN_RATE_LIMIT_WINDOW_MS,
    limit: options.limit || env.REGISTER_RATE_LIMIT_MAX,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({
        success: false,
        statusCode: 429,
        code: 'RATE_LIMITED',
        message: 'Too many registration attempts. Please try again later.',
      });
    },
  });
}

module.exports = {
  createLoginRateLimiter,
  createRegisterRateLimiter,
};
