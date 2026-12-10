const express = require('express');
const { requireAuth } = require('../middleware/requireAuth');
const {
  handleCreateShare,
  handleListDocumentShares,
  handleRevokeShare,
} = require('../controllers/share.controller');

function createShareRoutes() {
  const router = express.Router();

  router.use(requireAuth);

  router.post('/', handleCreateShare);
  router.get('/document/:documentId', handleListDocumentShares);
  router.delete('/:shareId', handleRevokeShare);

  return router;
}

module.exports = {
  createShareRoutes,
};
