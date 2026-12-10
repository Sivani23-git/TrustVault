const { validateCreateShareInput } = require('../validators/share.validator');
const {
  createShare,
  listDocumentShares,
  revokeShare,
} = require('../services/share.service');

/**
 * POST /api/shares
 */
async function handleCreateShare(req, res) {
  const input = validateCreateShareInput(req.body);
  const share = await createShare({
    ...input,
    ownerId: req.user._id,
  });

  res.status(201).json({
    success: true,
    message: 'Document shared successfully.',
    share,
  });
}

/**
 * GET /api/shares/document/:documentId
 */
async function handleListDocumentShares(req, res) {
  const shares = await listDocumentShares({
    documentId: req.params.documentId,
    ownerId: req.user._id,
  });

  res.status(200).json({
    success: true,
    shares,
  });
}

/**
 * DELETE /api/shares/:shareId
 */
async function handleRevokeShare(req, res) {
  const revoked = await revokeShare({
    shareId: req.params.shareId,
    ownerId: req.user._id,
  });

  res.status(200).json({
    success: true,
    message: 'Share revoked successfully.',
    share: revoked,
  });
}

module.exports = {
  handleCreateShare,
  handleListDocumentShares,
  handleRevokeShare,
};
