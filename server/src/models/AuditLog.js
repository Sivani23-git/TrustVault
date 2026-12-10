const mongoose = require('mongoose');

const AUDIT_ACTIONS = [
  'LOGIN_SUCCESS',
  'LOGIN_FAILURE',
  'LOGOUT',
  'DOCUMENT_UPLOAD',
  'DOCUMENT_DELETE',
  'DOCUMENT_VIEW',
  'DOCUMENT_DOWNLOAD',
  'DOCUMENT_SHARE',
  'SHARE_REVOKE',
  'ACCESS_DENIED',
];

const auditLogSchema = new mongoose.Schema(
  {
    sequence: {
      type: Number,
      required: true,
      min: 1,
    },
    actorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    action: {
      type: String,
      enum: {
        values: AUDIT_ACTIONS,
        message: 'Invalid audit event action.',
      },
      required: true,
    },
    documentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Document',
      default: null,
    },
    details: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    timestamp: {
      type: Date,
      required: true,
      default: () => new Date(),
    },
    previousHash: {
      type: String,
      required: true,
    },
    eventHash: {
      type: String,
      required: true,
    },
  },
  {
    versionKey: false,
    toJSON: {
      transform: (_doc, ret) => {
        ret.id = String(ret._id);
        delete ret._id;
        return ret;
      },
    },
  }
);

// Strictly enforce a linear, fork-free append-only chain at the index level
auditLogSchema.index({ sequence: 1 }, { unique: true });
auditLogSchema.index({ previousHash: 1 }, { unique: true });
auditLogSchema.index({ documentId: 1, sequence: 1 });
auditLogSchema.index({ actorId: 1, sequence: 1 });
auditLogSchema.index({ action: 1, timestamp: -1 });

function rejectMutation() {
  throw new Error('AuditLog records are append-only and cannot be updated or deleted.');
}

auditLogSchema.pre('updateOne', rejectMutation);
auditLogSchema.pre('updateMany', rejectMutation);
auditLogSchema.pre('findOneAndUpdate', rejectMutation);
auditLogSchema.pre('deleteOne', rejectMutation);
auditLogSchema.pre('deleteMany', rejectMutation);
auditLogSchema.pre('findOneAndDelete', rejectMutation);

/**
 * Projects an AuditLog record into safe API output.
 */
function toSafeAuditLog(entry) {
  const actorObj = entry.actorId;
  let actor = null;
  if (actorObj && typeof actorObj === 'object' && actorObj.email) {
    actor = {
      id: String(actorObj._id || actorObj.id),
      name: actorObj.name,
      email: actorObj.email,
    };
  } else if (actorObj) {
    actor = {
      id: String(actorObj),
    };
  }

  return {
    id: String(entry._id || entry.id),
    sequence: entry.sequence,
    actor,
    action: entry.action,
    documentId: entry.documentId ? String(entry.documentId) : null,
    details: entry.details || {},
    timestamp: entry.timestamp,
    previousHash: entry.previousHash,
    eventHash: entry.eventHash,
  };
}

const AuditLog = mongoose.models.AuditLog || mongoose.model('AuditLog', auditLogSchema);

module.exports = {
  AuditLog,
  AUDIT_ACTIONS,
  toSafeAuditLog,
};
