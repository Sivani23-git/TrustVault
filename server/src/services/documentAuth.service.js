const mongoose = require('mongoose');
const { Document } = require('../models/Document');
const { Share } = require('../models/Share');
const { recordAuditEvent } = require('./audit.service');
const AppError = require('../utils/AppError');

const DOCUMENT_ACTIONS = {
  VIEW: 'view',
  DOWNLOAD: 'download',
  DELETE: 'delete',
};

const SHARE_PERMISSIONS = {
  VIEW: 'view',
  DOWNLOAD: 'download',
};

/**
 * Maps each document action to the share permissions that authorize a non-owner.
 * Note: A `view` share permission NEVER authorizes downloading, and shares never
 * authorize deletion.
 */
const ACTION_ALLOWED_SHARE_PERMISSIONS = {
  [DOCUMENT_ACTIONS.VIEW]: new Set([SHARE_PERMISSIONS.VIEW, SHARE_PERMISSIONS.DOWNLOAD]),
  [DOCUMENT_ACTIONS.DOWNLOAD]: new Set([SHARE_PERMISSIONS.DOWNLOAD]),
  [DOCUMENT_ACTIONS.DELETE]: new Set(),
};

/**
 * Queries MongoDB on every request for an active, unrevoked share matching the
 * target document and authenticated recipient user.
 */
async function defaultFindActiveShare({ documentId, userId }) {
  if (!mongoose.Types.ObjectId.isValid(String(userId))) {
    return null;
  }

  return Share.findOne({
    documentId,
    sharedWith: userId,
    revokedAt: null,
  });
}

/**
 * Performs a fresh database-backed authorization check for a document action.
 * Deny-by-default: requires valid userId, valid documentId, existing Document,
 * and either ownership or a qualifying active share permission.
 */
async function authorizeDocumentAccess({
  documentId,
  userId,
  action,
  findActiveShare = defaultFindActiveShare,
}) {
  if (!userId) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED');
  }

  if (!documentId || !mongoose.Types.ObjectId.isValid(documentId)) {
    throw new AppError('Invalid document ID.', 400, 'INVALID_DOCUMENT_ID');
  }

  const allowedSharePermissions = ACTION_ALLOWED_SHARE_PERMISSIONS[action];
  if (!allowedSharePermissions) {
    throw new AppError('Invalid document access action.', 400, 'INVALID_ACTION');
  }

  // Fresh database lookup on every request (never cached)
  const doc = await Document.findById(documentId);
  if (!doc) {
    throw new AppError('Document not found.', 404, 'DOCUMENT_NOT_FOUND');
  }

  if (String(doc.ownerId) === String(userId)) {
    return {
      document: doc,
      accessLevel: 'owner',
    };
  }

  const activeShare = await findActiveShare({
    documentId: doc._id,
    userId,
  });

  if (
    activeShare &&
    !activeShare.revokedAt &&
    activeShare.revoked !== true &&
    (!activeShare.expiresAt || new Date(activeShare.expiresAt) > new Date()) &&
    allowedSharePermissions.has(activeShare.permission)
  ) {
    return {
      document: doc,
      accessLevel: activeShare.permission,
    };
  }

  await recordAuditEvent({
    actorId: userId,
    action: 'ACCESS_DENIED',
    documentId: doc._id,
    details: {
      attemptedAction: action,
      reason: 'forbidden',
    },
  });

  throw new AppError(
    'You do not have permission to access this document.',
    403,
    'FORBIDDEN'
  );
}

function authorizeDocumentView({ documentId, userId, findActiveShare }) {
  return authorizeDocumentAccess({
    documentId,
    userId,
    action: DOCUMENT_ACTIONS.VIEW,
    findActiveShare,
  });
}

function authorizeDocumentDownload({ documentId, userId, findActiveShare }) {
  return authorizeDocumentAccess({
    documentId,
    userId,
    action: DOCUMENT_ACTIONS.DOWNLOAD,
    findActiveShare,
  });
}

function authorizeDocumentDelete({ documentId, userId }) {
  return authorizeDocumentAccess({
    documentId,
    userId,
    action: DOCUMENT_ACTIONS.DELETE,
  });
}

module.exports = {
  DOCUMENT_ACTIONS,
  SHARE_PERMISSIONS,
  authorizeDocumentAccess,
  authorizeDocumentView,
  authorizeDocumentDownload,
  authorizeDocumentDelete,
};
