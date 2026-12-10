const helmet = require('helmet');
const cors = require('cors');
const { env } = require('../config/env');

function parseAllowedOrigins() {
  const configured = String(env.CLIENT_URL || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

  return configured.length <= 1 ? configured[0] || false : configured;
}

/**
 * Returns configured security middlewares for API routes (strict CSP + CORS).
 */
function getSecurityMiddlewares() {
  const helmetMiddleware = helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'none'"],
        frameAncestors: ["'none'"],
      },
    },
    crossOriginResourcePolicy: { policy: 'same-origin' },
    referrerPolicy: { policy: 'no-referrer' },
  });

  const corsMiddleware = cors({
    origin: parseAllowedOrigins(),
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token'],
  });

  return [helmetMiddleware, corsMiddleware];
}

/**
 * Returns Helmet CSP middleware tailored for serving the React SPA in production
 * while allowing ephemeral blob: object URLs for private PDF/PNG previews.
 */
function getSpaSecurityMiddleware() {
  return helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'blob:', 'data:'],
        frameSrc: ["'self'", 'blob:'],
        objectSrc: ["'self'", 'blob:'],
        connectSrc: ["'self'"],
        frameAncestors: ["'none'"],
      },
    },
    crossOriginResourcePolicy: { policy: 'same-origin' },
    referrerPolicy: { policy: 'no-referrer' },
  });
}

module.exports = {
  getSecurityMiddlewares,
  getSpaSecurityMiddleware,
};
