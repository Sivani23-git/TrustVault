const session = require('express-session');
const { MongoStore } = require('connect-mongo');
const mongoose = require('mongoose');
const { env, getSessionSecret } = require('./env');

/**
 * Returns cookie attributes shared between session creation and cookie clearing
 * so res.clearCookie matches the exact cookie flags.
 */
function getSessionCookieOptions() {
  const isProduction = env.NODE_ENV === 'production';

  return {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: isProduction,
  };
}

/**
 * Creates the express-session middleware backed by MongoDB via connect-mongo.
 * In test mode, accepts an optional custom store or falls back to MemoryStore
 * so unit/integration tests can execute without an external MongoDB cluster.
 */
function createSessionMiddleware({ store } = {}) {
  let sessionStore = store;

  if (!sessionStore && env.NODE_ENV !== 'test') {
    const storeOptions = {
      collectionName: 'sessions',
      ttl: env.SESSION_TTL_SECONDS,
      touchAfter: 24 * 3600,
      stringify: false,
    };

    if (mongoose.connection.readyState === 1) {
      storeOptions.client = mongoose.connection.getClient();
    } else if (env.MONGODB_URI) {
      storeOptions.mongoUrl = env.MONGODB_URI;
    } else {
      throw new Error('Cannot initialize MongoStore without an active MongoDB connection or MONGODB_URI.');
    }

    sessionStore = MongoStore.create(storeOptions);
  }

  const cookieOptions = getSessionCookieOptions();

  return session({
    name: env.SESSION_COOKIE_NAME,
    secret: getSessionSecret(),
    store: sessionStore,
    resave: false,
    saveUninitialized: false,
    proxy: env.TRUST_PROXY !== false,
    cookie: {
      ...cookieOptions,
      maxAge: env.SESSION_TTL_SECONDS * 1000,
    },
  });
}

module.exports = {
  createSessionMiddleware,
  getSessionCookieOptions,
};
