const { Document } = require('../models/Document');
const { User } = require('../models/User');
const { Share, toSafeShare } = require('../models/Share');
const { validateObjectId } = require('../validators/share.validator');
const { recordAuditEvent } = require('./audit.service');
const AppError = require('../utils/AppError');

/**
 * Creates a new active share record for an owned document and target recipient.
 */
async function createShare({ documentId, ownerId, recipientEmail, permission }) {
  validateObjectId(documentId, 'Invalid document ID.', 'INVALID_DOCUMENT_ID');

  const doc = await Document.findById(documentId);
  if (!doc) {
    throw new AppError('Document not found.', 404, 'DOCUMENT_NOT_FOUND');
  }

  if (String(doc.ownerId) !== String(ownerId)) {
    await recordAuditEvent({
      actorId: ownerId,
      action: 'ACCESS_DENIED',
      documentId: doc._id,
      details: {
        attemptedAction: 'share_create',
        reason: 'forbidden',
      },
    });
    throw new AppError(
      'Only the document owner can share this document.',
      403,
      'FORBIDDEN'
    );
  }

  const recipient = await User.findOne({ email: recipientEmail });
  if (!recipient) {
    throw new AppError(
      'No user account found with that email address.',
      404,
      'RECIPIENT_NOT_FOUND'
    );
  }

  const recipientId = String(recipient._id || recipient.id);
  if (recipientId === String(ownerId)) {
    throw new AppError(
      'You cannot share a document with yourself.',
      400,
      'SELF_SHARE_NOT_ALLOWED'
    );
  }

  const existingActiveShare = await Share.findOne({
    documentId: doc._id,
    sharedWith: recipientId,
    revokedAt: null,
  });

  if (existingActiveShare) {
    throw new AppError(
      'This document is already actively shared with that recipient.',
      409,
      'DUPLICATE_SHARE'
    );
  }

  let createdShare = null;
  try {
    createdShare = await Share.create({
      documentId: doc._id,
      ownerId,
      sharedWith: recipientId,
      permission,
      revokedAt: null,
    });

    await recordAuditEvent({
      actorId: ownerId,
      action: 'DOCUMENT_SHARE',
      documentId: doc._id,
      details: {
        shareId: String(createdShare._id),
        recipientId,
        recipientEmail: recipient.email,
        permission,
      },
    });

    return toSafeShare(createdShare, recipient);
  } catch (err) {
    if (createdShare && createdShare._id) {
      await Share.deleteOne({ _id: createdShare._id }).catch(() => {});
    }
    if (err && err.code === 11000) {
      throw new AppError(
        'This document is already actively shared with that recipient.',
        409,
        'DUPLICATE_SHARE'
      );
    }
    throw err;
  }
}

/**
 * Lists active shares for a document, restricted exclusively to its owner.
 */
async function listDocumentShares({ documentId, ownerId }) {
  validateObjectId(documentId, 'Invalid document ID.', 'INVALID_DOCUMENT_ID');

  const doc = await Document.findById(documentId);
  if (!doc) {
    throw new AppError('Document not found.', 404, 'DOCUMENT_NOT_FOUND');
  }

  if (String(doc.ownerId) !== String(ownerId)) {
    await recordAuditEvent({
      actorId: ownerId,
      action: 'ACCESS_DENIED',
      documentId: doc._id,
      details: {
        attemptedAction: 'share_list',
        reason: 'forbidden',
      },
    });
    throw new AppError(
      'Only the document owner can view its shares.',
      403,
      'FORBIDDEN'
    );
  }

  const shares = await Share.find({
    documentId: doc._id,
    ownerId,
    revokedAt: null,
  })
    .populate('sharedWith', 'name email')
    .sort({ createdAt: -1 });

  return shares.map((share) => toSafeShare(share));
}

/**
 * Revokes an active share by stamping revokedAt without deleting the record.
 * Takes effect immediately on all subsequent authorization checks.
 */
async function revokeShare({ shareId, ownerId }) {
  validateObjectId(shareId, 'Invalid share ID.', 'INVALID_SHARE_ID');

  const share = await Share.findById(shareId);
  if (!share) {
    throw new AppError('Share not found.', 404, 'SHARE_NOT_FOUND');
  }

  if (String(share.ownerId) !== String(ownerId)) {
    await recordAuditEvent({
      actorId: ownerId,
      action: 'ACCESS_DENIED',
      documentId: share.documentId,
      details: {
        attemptedAction: 'share_revoke',
        shareId: String(share._id),
        reason: 'forbidden',
      },
    });
    throw new AppError(
      'Only the document owner can revoke this share.',
      403,
      'FORBIDDEN'
    );
  }

  if (share.revokedAt !== null && share.revokedAt !== undefined) {
    throw new AppError('This share has already been revoked.', 400, 'SHARE_ALREADY_REVOKED');
  }

  const revokedAt = new Date();
  share.revokedAt = revokedAt;
  await share.save();

  try {
    await recordAuditEvent({
      actorId: ownerId,
      action: 'SHARE_REVOKE',
      documentId: share.documentId,
      details: {
        shareId: String(share._id),
        recipientId: String(share.sharedWith),
        revokedAt: revokedAt.toISOString(),
      },
    });
  } catch (err) {
    share.revokedAt = null;
    await share.save().catch(() => {});
    throw err;
  }

  return {
    id: String(share._id),
    documentId: String(share.documentId),
    revokedAt: share.revokedAt,
  };
}

module.exports = {
  createShare,
  listDocumentShares,
  revokeShare,
};
