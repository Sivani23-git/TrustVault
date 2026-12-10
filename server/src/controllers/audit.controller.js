const {
  getDocumentAuditLogs,
  verifyDocumentAuditLogs,
} = require('../services/audit.service');

/**
 * GET /api/audit/:documentId
 * Returns chronological audit records for an owner or authorized admin.
 */
async function handleGetDocumentAuditLogs(req, res) {
  const result = await getDocumentAuditLogs({
    documentId: req.params.documentId,
    user: req.user,
  });

  res.status(200).json({
    success: true,
    document: result.document,
    logs: result.logs,
  });
}

/**
 * GET /api/audit/:documentId/verify
 * Authorizes access and recalculates HMAC-SHA256 hash chain integrity.
 */
async function handleVerifyDocumentAuditLogs(req, res) {
  const verification = await verifyDocumentAuditLogs({
    documentId: req.params.documentId,
    user: req.user,
  });

  res.status(200).json({
    success: true,
    verification,
  });
}

module.exports = {
  handleGetDocumentAuditLogs,
  handleVerifyDocumentAuditLogs,
};
