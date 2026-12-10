const express = require('express');
const { env } = require('../config/env');
const { requireAuth } = require('../middleware/requireAuth');
const { createUploadMiddleware } = require('../middleware/upload');
const {
  createUploadDocumentHandler,
  handleListOwnedDocuments,
  handleListSharedDocuments,
  handleViewDocument,
  handleDownloadDocument,
  handleDeleteOwnedDocument,
} = require('../controllers/document.controller');

function createDocumentRoutes(options = {}) {
  const router = express.Router();
  const maxFileSizeBytes = options.maxFileSizeBytes || env.MAX_FILE_SIZE_BYTES;
  const upload = createUploadMiddleware(maxFileSizeBytes);

  router.use(requireAuth);

  router.post(
    '/upload',
    upload.single('file'),
    createUploadDocumentHandler(maxFileSizeBytes)
  );
  router.get('/owned', handleListOwnedDocuments);
  router.get('/shared', handleListSharedDocuments);
  router.get('/:id/view', handleViewDocument);
  router.get('/:id/download', handleDownloadDocument);
  router.delete('/:id', handleDeleteOwnedDocument);

  return router;
}

module.exports = {
  createDocumentRoutes,
};
