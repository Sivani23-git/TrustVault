const bcrypt = require('bcrypt');
const crypto = require('crypto');
const { env } = require('../config/env');
const { User, toSafeProfile } = require('../models/User');
const { recordAuditEvent } = require('./audit.service');
const AppError = require('../utils/AppError');

let dummyHashPromise = null;

/**
 * Generates an in-memory bcrypt hash once per process so invalid-email logins
 * still perform a bcrypt comparison and resist timing-based user enumeration.
 */
function getDummyHash() {
  if (!dummyHashPromise) {
    const randomToken = crypto.randomBytes(24).toString('hex');
    dummyHashPromise = bcrypt.hash(randomToken, 10);
  }
  return dummyHashPromise;
}

/**
 * Registers a new user account with a bcrypt-hashed password.
 */
async function registerUser({ name, email, password }) {
  const existingUser = await User.findOne({ email });
  if (existingUser) {
    throw new AppError(
      'An account with this email already exists.',
      409,
      'EMAIL_EXISTS'
    );
  }

  const passwordHash = await bcrypt.hash(password, env.BCRYPT_SALT_ROUNDS);

  try {
    const createdUser = await User.create({
      name,
      email,
      passwordHash,
      role: 'user',
    });

    return toSafeProfile(createdUser);
  } catch (err) {
    if (err && err.code === 11000) {
      throw new AppError(
        'An account with this email already exists.',
        409,
        'EMAIL_EXISTS'
      );
    }
    throw err;
  }
}

/**
 * Verifies user credentials against the stored bcrypt hash and returns a safe profile.
 */
async function authenticateUser({ email, password, clientIp = null }) {
  const user = await User.findOne({ email }).select('+passwordHash');

  if (!user || !user.passwordHash) {
    await bcrypt.compare(password, await getDummyHash());
    await recordAuditEvent({
      actorId: null,
      action: 'LOGIN_FAILURE',
      documentId: null,
      details: {
        attemptedEmail: email,
        reason: 'invalid_credentials',
        ip: clientIp,
      },
    });
    throw new AppError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
  }

  const isMatch = await bcrypt.compare(password, user.passwordHash);
  if (!isMatch) {
    await recordAuditEvent({
      actorId: user._id || user.id,
      action: 'LOGIN_FAILURE',
      documentId: null,
      details: {
        attemptedEmail: email,
        reason: 'invalid_credentials',
        ip: clientIp,
      },
    });
    throw new AppError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
  }

  return toSafeProfile(user);
}

module.exports = {
  registerUser,
  authenticateUser,
};
