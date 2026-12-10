const mongoose = require('mongoose');
const { getGridFSBucket } = require('../config/db');
const { env } = require('../config/env');
const { Document, toSafeDocument } = require('../models/Document');
const { Share } = require('../models/Share');
const {
  validateUploadedDocument,
  generateStoredFilename,
} = require('../validators/document.validator');
const {
  authorizeDocumentView,
  authorizeDocumentDownload,
  authorizeDocumentDelete,
} = require('./documentAuth.service');
const { recordAuditEvent } = require('./audit.service');
const AppError = require('../utils/AppError');

const INLINE_VIEWABLE_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'text/plain',
]);

/**
 * Safely formats a Content-Disposition header value without header injection.
 */
function buildContentDisposition(dispositionType, filename) {
  const rawName = String(filename || 'document');
  const safeAscii =
    rawName
      .replace(/[\r\n"\\;/]/g, '_')
      .replace(/[^\x20-\x7e]/g, '_')
      .trim() || 'document';

  const encodedUtf8 = encodeURIComponent(rawName).replace(
    /['()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`
  );

  return `${dispositionType}; filename="${safeAscii}"; filename*=UTF-8''${encodedUtf8}`;
}

function toGridFsObjectId(gridFsId) {
  if (typeof gridFsId === 'string' && mongoose.Types.ObjectId.isValid(gridFsId)) {
    return new mongoose.Types.ObjectId(gridFsId);
  }
  return gridFsId;
}

/**
 * Streams an in-memory Buffer into the private MongoDB GridFS bucket.
 */
function uploadBufferToGridFS(bucket, { storedName, buffer, ownerId, mimeType }) {
  return new Promise((resolve, reject) => {
    const uploadStream = bucket.openUploadStream(storedName, {
      metadata: {
        ownerId: String(ownerId),
        mimeType,
        isPrivate: true,
      },
    });

    uploadStream.on('error', (err) => reject(err));
    uploadStream.on('finish', () => resolve(uploadStream.id));

    uploadStream.end(buffer);
  });
}

/**
 * Deletes a GridFS file by ID, ignoring "File not found" errors during cleanup.
 */
async function deleteGridFsFileSafely(bucket, gridFsId, { ignoreNotFound = false } = {}) {
  if (!gridFsId) return;

  try {
    await bucket.delete(toGridFsObjectId(gridFsId));
  } catch (err) {
    if (ignoreNotFound && err && /file not found/i.test(err.message || '')) {
      return;
    }
    throw err;
  }
}

/**
 * Validates file content, streams to private GridFS, and records Document metadata.
 * Cleans up the GridFS object if metadata creation fails.
 */
async function uploadDocument({ ownerId, file, maxFileSizeBytes = env.MAX_FILE_SIZE_BYTES }) {
  if (!ownerId) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED');
  }

  const validated = validateUploadedDocument(file, maxFileSizeBytes);
  const storedName = generateStoredFilename(validated.ext);
  const bucket = getGridFSBucket();

  const gridFsId = await uploadBufferToGridFS(bucket, {
    storedName,
    buffer: validated.buffer,
    ownerId,
    mimeType: validated.mimeType,
  });

  let createdDoc = null;
  try {
    createdDoc = await Document.create({
      ownerId,
      originalName: validated.originalName,
      storedName,
      mimeType: validated.mimeType,
      fileSize: validated.fileSize,
      gridFsId,
      isPrivate: true,
    });

    await recordAuditEvent({
      actorId: ownerId,
      action: 'DOCUMENT_UPLOAD',
      documentId: createdDoc._id,
      details: {
        originalName: createdDoc.originalName,
        mimeType: createdDoc.mimeType,
        fileSize: createdDoc.fileSize,
      },
    });

    return toSafeDocument(createdDoc);
  } catch (err) {
    if (createdDoc && createdDoc._id) {
      await Document.deleteOne({ _id: createdDoc._id, ownerId }).catch(() => {});
    }
    await deleteGridFsFileSafely(bucket, gridFsId, { ignoreNotFound: true }).catch(() => {});
    throw err;
  }
}

/**
 * Lists metadata for documents owned exclusively by the authenticated user.
 */
async function listOwnedDocuments(ownerId) {
  const docs = await Document.find({ ownerId }).sort({ createdAt: -1 });
  return docs.map(toSafeDocument);
}

/**
 * Lists documents actively shared with the authenticated user without
 * exposing GridFS storage IDs or raw file contents.
 */
async function listSharedDocuments(userId) {
  const shares = await Share.find({
    sharedWith: userId,
    revokedAt: null,
  })
    .populate('documentId')
    .populate('ownerId', 'name email')
    .sort({ createdAt: -1 });

  return shares
    .filter((share) => Boolean(share.documentId))
    .map((share) => {
      const ownerObj = share.ownerId || {};
      return {
        shareId: String(share._id || share.id),
        permission: share.permission,
        sharedAt: share.createdAt,
        document: toSafeDocument(share.documentId),
        owner: {
          id: String(ownerObj._id || ownerObj.id || ''),
          name: ownerObj.name || '',
          email: ownerObj.email || '',
        },
      };
    });
}

/**
 * Authorizes access via the centralized authorization service and opens a
 * GridFS download stream for either inline viewing or attachment download.
 */
async function getAuthorizedDocumentStream({ documentId, userId, mode }) {
  const isViewMode = mode === 'view';
  const { document: doc, accessLevel } = isViewMode
    ? await authorizeDocumentView({ documentId, userId })
    : await authorizeDocumentDownload({ documentId, userId });

  if (isViewMode && !INLINE_VIEWABLE_MIME_TYPES.has(doc.mimeType)) {
    throw new AppError(
      'This document format cannot be viewed inline. Please download the document instead.',
      415,
      'UNSUPPORTED_INLINE_FORMAT'
    );
  }

  const bucket = getGridFSBucket();
  const gridFsObjectId = toGridFsObjectId(doc.gridFsId);
  const storedFiles = await bucket.find({ _id: gridFsObjectId }).toArray();

  if (!storedFiles || storedFiles.length === 0) {
    throw new AppError(
      'Document file content is missing from storage.',
      404,
      'FILE_NOT_FOUND'
    );
  }

  const gridFsFile = storedFiles[0];
  const stream = bucket.openDownloadStream(gridFsObjectId);

  try {
    await recordAuditEvent({
      actorId: userId,
      action: isViewMode ? 'DOCUMENT_VIEW' : 'DOCUMENT_DOWNLOAD',
      documentId: doc._id,
      details: {
        originalName: doc.originalName,
        mimeType: doc.mimeType,
        accessLevel,
      },
    });
  } catch (err) {
    if (typeof stream.destroy === 'function') {
      stream.destroy();
    }
    throw err;
  }

  const contentType =
    doc.mimeType === 'text/plain' ? 'text/plain; charset=utf-8' : doc.mimeType;
  const contentLength =
    typeof gridFsFile.length === 'number' ? gridFsFile.length : doc.fileSize;
  const contentDisposition = buildContentDisposition(
    isViewMode ? 'inline' : 'attachment',
    doc.originalName
  );

  return {
    stream,
    contentType,
    contentLength,
    contentDisposition,
    document: toSafeDocument(doc),
  };
}

/**
 * Deletes an owned document's GridFS content and metadata after verifying ownership,
 * revoking all active Share records (preserving history), and recording DOCUMENT_DELETE.
 * Uses MongoDB transactions when running on a replica set to avoid partial deletion.
 */
async function deleteOwnedDocument({ documentId, ownerId }) {
  const { document: doc } = await authorizeDocumentDelete({
    documentId,
    userId: ownerId,
  });

  await recordAuditEvent({
    actorId: ownerId,
    action: 'DOCUMENT_DELETE',
    documentId: doc._id,
    details: {
      originalName: doc.originalName,
      mimeType: doc.mimeType,
      fileSize: doc.fileSize,
    },
  });

  const revokedAt = new Date();
  const canUseSession =
    mongoose.connection.readyState === 1 && typeof mongoose.startSession === 'function';

  let metadataDeletedInTx = false;
  if (canUseSession) {
    const dbSession = await mongoose.startSession();
    try {
      await dbSession.withTransaction(async () => {
        await Share.updateMany(
          { documentId: doc._id, revokedAt: null },
          { $set: { revokedAt } },
          { session: dbSession }
        );
        await Document.deleteOne({ _id: doc._id, ownerId }, { session: dbSession });
      });
      metadataDeletedInTx = true;
    } catch (err) {
      const isTxUnsupported =
        err &&
        (err.code === 20 ||
          /transaction numbers are only allowed on a replica set/i.test(err.message || ''));
      if (!isTxUnsupported) {
        throw err;
      }
    } finally {
      await dbSession.endSession();
    }
  }

  if (!metadataDeletedInTx) {
    const activeShares = await Share.find({ documentId: doc._id, revokedAt: null });
    const activeShareIds = activeShares.map((s) => s._id);

    await Share.updateMany(
      { documentId: doc._id, revokedAt: null },
      { $set: { revokedAt } }
    );

    try {
      await Document.deleteOne({ _id: doc._id, ownerId });
    } catch (err) {
      if (activeShareIds.length > 0) {
        await Share.updateMany(
          { _id: { $in: activeShareIds } },
          { $set: { revokedAt: null } }
        ).catch(() => {});
      }
      throw err;
    }
  }

  const bucket = getGridFSBucket();
  await deleteGridFsFileSafely(bucket, doc.gridFsId, { ignoreNotFound: true });

  return {
    id: String(doc._id),
    revokedAt,
  };
}

module.exports = {
  INLINE_VIEWABLE_MIME_TYPES,
  buildContentDisposition,
  uploadDocument,
  listOwnedDocuments,
  listSharedDocuments,
  getAuthorizedDocumentStream,
  deleteOwnedDocument,
};
