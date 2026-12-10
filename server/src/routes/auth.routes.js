const express = require('express');
const { getCsrfToken, register, login, logout, getMe } = require('../controllers/auth.controller');
const { requireAuth } = require('../middleware/requireAuth');
const {
  createLoginRateLimiter,
  createRegisterRateLimiter,
} = require('../middleware/rateLimiter');

function createAuthRoutes(options = {}) {
  const router = express.Router();
  const loginRateLimiter = createLoginRateLimiter(options.loginRateLimit);
  const registerRateLimiter = createRegisterRateLimiter(options.registerRateLimit);

  router.get('/csrf-token', getCsrfToken);
  router.post('/register', registerRateLimiter, register);
  router.post('/login', loginRateLimiter, login);
  router.post('/logout', logout);
  router.get('/me', requireAuth, getMe);

  return router;
}

module.exports = {
  createAuthRoutes,
};
