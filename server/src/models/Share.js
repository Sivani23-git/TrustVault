const mongoose = require('mongoose');

const SHARE_PERMISSION_VALUES = ['view', 'download'];

const shareSchema = new mongoose.Schema(
  {
    documentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Document',
      required: [true, 'Document reference is required.'],
    },
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Owner reference is required.'],
    },
    sharedWith: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Recipient user reference is required.'],
      validate: {
        validator(value) {
          return !this.ownerId || String(value) !== String(this.ownerId);
        },
        message: 'Cannot share a document with yourself.',
      },
    },
    permission: {
      type: String,
      enum: {
        values: SHARE_PERMISSION_VALUES,
        message: 'Permission must be either view or download.',
      },
      required: [true, 'Permission is required.'],
    },
    revokedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    toJSON: {
      transform: (_doc, ret) => {
        ret.id = String(ret._id);
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

// Prevent duplicate active shares for the same document and recipient while keeping revoked history
shareSchema.index(
  { documentId: 1, sharedWith: 1 },
  {
    unique: true,
    partialFilterExpression: { revokedAt: null },
  }
);
shareSchema.index({ sharedWith: 1, revokedAt: 1, createdAt: -1 });
shareSchema.index({ documentId: 1, ownerId: 1, revokedAt: 1, createdAt: -1 });

/**
 * Projects a Share record (with populated or passed recipient user) into safe API metadata.
 */
function toSafeShare(share, recipientOverride = null) {
  const recipientObj = recipientOverride || share.sharedWith;
  let recipient = null;

  if (recipientObj && typeof recipientObj === 'object' && recipientObj.email) {
    recipient = {
      id: String(recipientObj._id || recipientObj.id),
      name: recipientObj.name,
      email: recipientObj.email,
    };
  } else if (recipientObj) {
    recipient = {
      id: String(recipientObj),
    };
  }

  return {
    id: String(share._id || share.id),
    documentId: String(
      share.documentId && share.documentId._id ? share.documentId._id : share.documentId
    ),
    permission: share.permission,
    createdAt: share.createdAt,
    revokedAt: share.revokedAt || null,
    recipient,
  };
}

const Share = mongoose.models.Share || mongoose.model('Share', shareSchema);

module.exports = {
  Share,
  SHARE_PERMISSION_VALUES,
  toSafeShare,
};
