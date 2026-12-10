const { env } = require('../config/env');
const { getSessionCookieOptions } = require('../config/session');
const { validateRegisterInput, validateLoginInput } = require('../validators/auth.validator');
const { registerUser, authenticateUser } = require('../services/auth.service');
const { recordAuditEvent } = require('../services/audit.service');
const { ensureCsrfToken, rotateCsrfToken } = require('../middleware/csrf');

function regenerateSession(req) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((err) => (err ? reject(err) : resolve()));
  });
}

function saveSession(req) {
  return new Promise((resolve, reject) => {
    req.session.save((err) => (err ? reject(err) : resolve()));
  });
}

function destroySession(req) {
  return new Promise((resolve, reject) => {
    if (!req.session) {
      resolve();
      return;
    }
    req.session.destroy((err) => (err ? reject(err) : resolve()));
  });
}

/**
 * GET /api/auth/csrf-token
 * Issues or returns the session-bound CSRF token without mutating domain state.
 */
async function getCsrfToken(req, res) {
  const csrfToken = ensureCsrfToken(req);
  await saveSession(req);

  res.status(200).json({
    success: true,
    csrfToken,
  });
}

/**
 * POST /api/auth/register
 */
async function register(req, res) {
  const input = validateRegisterInput(req.body);
  const user = await registerUser(input);

  res.status(201).json({
    success: true,
    message: 'Registration successful.',
    user,
  });
}

/**
 * POST /api/auth/login
 * Regenerates the session ID on authentication and stores only userId in the session.
 */
async function login(req, res) {
  const input = validateLoginInput(req.body);
  const user = await authenticateUser({ ...input, clientIp: req.ip });

  await regenerateSession(req);
  req.session.userId = user.id;
  const csrfToken = rotateCsrfToken(req);
  await saveSession(req);

  try {
    await recordAuditEvent({
      actorId: user.id,
      action: 'LOGIN_SUCCESS',
      documentId: null,
      details: {
        email: user.email,
        ip: req.ip,
      },
    });
  } catch (err) {
    await destroySession(req).catch(() => {});
    res.clearCookie(env.SESSION_COOKIE_NAME, getSessionCookieOptions());
    throw err;
  }

  res.status(200).json({
    success: true,
    message: 'Login successful.',
    user,
    csrfToken,
  });
}

/**
 * POST /api/auth/logout
 * Destroys the server-side session and clears the session cookie with matching options.
 */
async function logout(req, res) {
  const actorId = req.session && req.session.userId ? req.session.userId : null;

  await recordAuditEvent({
    actorId,
    action: 'LOGOUT',
    documentId: null,
    details: {
      ip: req.ip,
    },
  });

  await destroySession(req);
  res.clearCookie(env.SESSION_COOKIE_NAME, getSessionCookieOptions());

  res.status(200).json({
    success: true,
    message: 'Logged out successfully.',
  });
}

/**
 * GET /api/auth/me
 */
function getMe(req, res) {
  res.status(200).json({
    success: true,
    user: req.user,
    csrfToken: ensureCsrfToken(req),
  });
}

module.exports = {
  getCsrfToken,
  register,
  login,
  logout,
  getMe,
};
