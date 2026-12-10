const mongoose = require('mongoose');

const ALLOWED_MIME_TYPES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
  'image/png',
];

const documentSchema = new mongoose.Schema(
  {
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Document owner is required.'],
      index: true,
    },
    originalName: {
      type: String,
      required: [true, 'Original filename is required.'],
      trim: true,
      maxlength: [255, 'Original filename must not exceed 255 characters.'],
    },
    storedName: {
      type: String,
      required: [true, 'Stored filename is required.'],
      unique: true,
      trim: true,
    },
    mimeType: {
      type: String,
      required: [true, 'MIME type is required.'],
      enum: {
        values: ALLOWED_MIME_TYPES,
        message: 'Unsupported document MIME type.',
      },
    },
    fileSize: {
      type: Number,
      required: [true, 'File size is required.'],
      min: [1, 'Uploaded file cannot be empty.'],
    },
    gridFsId: {
      type: mongoose.Schema.Types.ObjectId,
      required: [true, 'GridFS file ID is required.'],
      unique: true,
    },
    isPrivate: {
      type: Boolean,
      default: true,
      required: true,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    toJSON: {
      transform: (_doc, ret) => {
        ret.id = String(ret._id);
        delete ret._id;
        delete ret.__v;
        delete ret.gridFsId;
        delete ret.ownerId;
        return ret;
      },
    },
  }
);

documentSchema.index({ ownerId: 1, createdAt: -1 });

/**
 * Projects a Document record into a safe API representation without exposing
 * internal GridFS storage IDs or raw file bytes.
 */
function toSafeDocument(doc) {
  return {
    id: String(doc._id || doc.id),
    originalName: doc.originalName,
    storedName: doc.storedName,
    mimeType: doc.mimeType,
    fileSize: doc.fileSize,
    isPrivate: doc.isPrivate !== false,
    createdAt: doc.createdAt,
  };
}

documentSchema.methods.toSafeDocument = function () {
  return toSafeDocument(this);
};

const Document = mongoose.models.Document || mongoose.model('Document', documentSchema);

module.exports = {
  Document,
  ALLOWED_MIME_TYPES,
  toSafeDocument,
};
