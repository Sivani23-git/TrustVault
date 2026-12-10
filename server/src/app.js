const fs = require('fs');
const path = require('path');
const express = require('express');
const { env } = require('./config/env');
const { createSessionMiddleware } = require('./config/session');
const {
  getSecurityMiddlewares,
  getSpaSecurityMiddleware,
} = require('./middleware/security');
const { csrfProtection } = require('./middleware/csrf');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');
const { createApiRoutes } = require('./routes');

/**
 * Creates and configures the Express application.
 * Private documents are stored exclusively in MongoDB GridFS; no static upload
 * directory is exposed. In production (or when SERVE_CLIENT=true), serves the
 * compiled frontend bundle from client/dist over the same origin.
 */
function createApp(options = {}) {
  const app = express();

  app.disable('x-powered-by');

  if (env.TRUST_PROXY !== false) {
    app.set('trust proxy', env.TRUST_PROXY);
  }

  app.use('/api', ...getSecurityMiddlewares());
  app.use('/api', express.json({ limit: '1mb' }));
  app.use('/api', express.urlencoded({ extended: false, limit: '1mb' }));
  app.use('/api', createSessionMiddleware(options.session));
  app.use('/api', csrfProtection);

  app.use('/api', createApiRoutes({ auth: options.auth, documents: options.documents }));
  app.use('/api', notFoundHandler);

  const shouldServeClient =
    options.serveClient !== undefined
      ? Boolean(options.serveClient)
      : env.NODE_ENV === 'production' || env.SERVE_CLIENT;
  const clientDistPath = path.resolve(__dirname, '../../client/dist');
  const clientIndexHtml = path.join(clientDistPath, 'index.html');

  if (shouldServeClient && fs.existsSync(clientIndexHtml)) {
    app.use(getSpaSecurityMiddleware());
    app.use(express.static(clientDistPath, { index: false }));
    app.get(/^(?!\/api(?:\/|$)).*/, (_req, res) => {
      res.sendFile(clientIndexHtml);
    });
  } else {
    app.use(notFoundHandler);
  }

  app.use(errorHandler);

  return app;
}

module.exports = {
  createApp,
};
