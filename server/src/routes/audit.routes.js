const express = require('express');
const { requireAuth } = require('../middleware/requireAuth');
const {
  handleGetDocumentAuditLogs,
  handleVerifyDocumentAuditLogs,
} = require('../controllers/audit.controller');

/**
 * Append-only audit read & integrity verification routes.
 * Intentionally exposes NO POST, PUT, PATCH, or DELETE routes.
 */
function createAuditRoutes() {
  const router = express.Router();

  router.use(requireAuth);

  router.get('/:documentId/verify', handleVerifyDocumentAuditLogs);
  router.get('/:documentId', handleGetDocumentAuditLogs);

  return router;
}

module.exports = {
  createAuditRoutes,
};
