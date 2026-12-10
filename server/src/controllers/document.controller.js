const { env } = require('../config/env');
const {
  uploadDocument,
  listOwnedDocuments,
  listSharedDocuments,
  getAuthorizedDocumentStream,
  deleteOwnedDocument,
} = require('../services/document.service');

/**
 * POST /api/documents/upload
 * Stores a private document in GridFS owned exclusively by req.user._id.
 */
function createUploadDocumentHandler(maxFileSizeBytes = env.MAX_FILE_SIZE_BYTES) {
  return async function handleUploadDocument(req, res) {
    const document = await uploadDocument({
      ownerId: req.user._id,
      file: req.file,
      maxFileSizeBytes,
    });

    res.status(201).json({
      success: true,
      message: 'Document uploaded securely.',
      document,
    });
  };
}

/**
 * GET /api/documents/owned
 * Returns safe metadata for documents owned by the authenticated user.
 */
async function handleListOwnedDocuments(req, res) {
  const documents = await listOwnedDocuments(req.user._id);

  res.status(200).json({
    success: true,
    documents,
  });
}

/**
 * GET /api/documents/shared
 * Returns metadata for documents actively shared with the authenticated user.
 */
async function handleListSharedDocuments(req, res) {
  const documents = await listSharedDocuments(req.user._id);

  res.status(200).json({
    success: true,
    documents,
  });
}

/**
 * Streams a GridFS file to the HTTP response with hardened headers.
 */
async function streamDocumentResponse(req, res, next, mode) {
  const result = await getAuthorizedDocumentStream({
    documentId: req.params.id,
    userId: req.user._id,
    mode,
  });

  res.setHeader('Content-Type', result.contentType);
  res.setHeader('Content-Disposition', result.contentDisposition);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate');
  res.setHeader('Pragma', 'no-cache');

  if (typeof result.contentLength === 'number') {
    res.setHeader('Content-Length', String(result.contentLength));
  }

  result.stream.on('error', (err) => {
    if (!res.headersSent) {
      next(err);
      return;
    }
    res.destroy(err);
  });

  res.on('close', () => {
    if (!res.writableEnded && typeof result.stream.destroy === 'function') {
      result.stream.destroy();
    }
  });

  result.stream.pipe(res);
}

/**
 * GET /api/documents/:id/view
 * Streams supported documents inline from private GridFS after authorization.
 */
function handleViewDocument(req, res, next) {
  return streamDocumentResponse(req, res, next, 'view');
}

/**
 * GET /api/documents/:id/download
 * Streams documents as attachments from private GridFS after authorization.
 */
function handleDownloadDocument(req, res, next) {
  return streamDocumentResponse(req, res, next, 'download');
}

/**
 * DELETE /api/documents/:id
 * Deletes an owned document's GridFS payload and metadata record.
 */
async function handleDeleteOwnedDocument(req, res) {
  const deleted = await deleteOwnedDocument({
    documentId: req.params.id,
    ownerId: req.user._id,
  });

  res.status(200).json({
    success: true,
    message: 'Document deleted successfully.',
    deletedId: deleted.id,
  });
}

module.exports = {
  createUploadDocumentHandler,
  handleListOwnedDocuments,
  handleListSharedDocuments,
  handleViewDocument,
  handleDownloadDocument,
  handleDeleteOwnedDocument,
};
