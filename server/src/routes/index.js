const express = require('express');
const healthRoutes = require('./health.routes');
const { createAuthRoutes } = require('./auth.routes');
const { createDocumentRoutes } = require('./document.routes');
const { createShareRoutes } = require('./share.routes');
const { createAuditRoutes } = require('./audit.routes');

function createApiRoutes(options = {}) {
  const router = express.Router();

  router.use('/health', healthRoutes);
  router.use('/auth', createAuthRoutes(options.auth));
  router.use('/documents', createDocumentRoutes(options.documents));
  router.use('/shares', createShareRoutes());
  router.use('/audit', createAuditRoutes());

  return router;
}

module.exports = {
  createApiRoutes,
};
