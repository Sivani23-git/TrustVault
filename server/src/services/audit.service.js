const crypto = require('crypto');
const mongoose = require('mongoose');
const { getAuditHmacSecret } = require('../config/env');
const { AuditLog, AUDIT_ACTIONS, toSafeAuditLog } = require('../models/AuditLog');
const { Document } = require('../models/Document');
const AppError = require('../utils/AppError');

const GENESIS_HASH = '0'.repeat(64);
const SENSITIVE_KEY_PATTERN = /password|secret|token|cookie|sessionid|hash|buffer|content/i;
const MAX_CONCURRENCY_RETRIES = 5;

let auditWriteQueue = Promise.resolve();

function enqueueAuditWrite(taskFn) {
  const run = auditWriteQueue.then(taskFn, taskFn);
  auditWriteQueue = run.catch(() => {});
  return run;
}

/**
 * Recursively strips any sensitive keys from audit metadata details.
 */
function sanitizeAuditDetails(value) {
  if (value === null || value === undefined) return {};
  if (typeof value !== 'object') return value;
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map((item) => sanitizeAuditDetails(item));

  const cleaned = {};
  for (const key of Object.keys(value)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      continue;
    }
    const item = value[key];
    if (item !== undefined && typeof item !== 'function') {
      cleaned[key] = sanitizeAuditDetails(item);
    }
  }
  return cleaned;
}

/**
 * Produces a deterministic object structure with sorted keys for canonical JSON serialization.
 */
function canonicalizeValue(value) {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(canonicalizeValue);

  const sorted = {};
  for (const key of Object.keys(value).sort()) {
    const entry = value[key];
    if (entry !== undefined && typeof entry !== 'function') {
      sorted[key] = canonicalizeValue(entry);
    }
  }
  return sorted;
}

function buildCanonicalPayload({
  sequence,
  actorId,
  action,
  documentId,
  details,
  timestamp,
  previousHash,
}) {
  return JSON.stringify(
    canonicalizeValue({
      sequence,
      actorId: actorId ? String(actorId) : null,
      action,
      documentId: documentId ? String(documentId) : null,
      details: sanitizeAuditDetails(details),
      timestamp: new Date(timestamp).toISOString(),
      previousHash,
    })
  );
}

/**
 * Calculates HMAC-SHA256 for a canonical audit event record.
 */
function computeEventHash(eventFields, hmacSecret = getAuditHmacSecret()) {
  const payload = buildCanonicalPayload(eventFields);
  return crypto.createHmac('sha256', hmacSecret).update(payload).digest('hex');
}

function hashesEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) {
    return false;
  }
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
  } catch {
    return false;
  }
}

async function createAuditRecordAttempt({ actorId, action, documentId, details }, session = null) {
  let latestQuery = AuditLog.findOne({});
  if (latestQuery && typeof latestQuery.sort === 'function') {
    latestQuery = latestQuery.sort({ sequence: -1 });
  }
  if (session && latestQuery && typeof latestQuery.session === 'function') {
    latestQuery = latestQuery.session(session);
  }
  const latestEvent = await latestQuery;

  const sequence = latestEvent ? latestEvent.sequence + 1 : 1;
  const previousHash = latestEvent ? latestEvent.eventHash : GENESIS_HASH;
  const timestamp = new Date();
  const safeDetails = sanitizeAuditDetails(details || {});

  // Login and logout events must never reference a document
  const effectiveDocumentId =
    action === 'LOGIN_SUCCESS' || action === 'LOGIN_FAILURE' || action === 'LOGOUT'
      ? null
      : documentId || null;

  const eventHash = computeEventHash({
    sequence,
    actorId: actorId || null,
    action,
    documentId: effectiveDocumentId,
    details: safeDetails,
    timestamp,
    previousHash,
  });

  const payload = {
    sequence,
    actorId: actorId || null,
    action,
    documentId: effectiveDocumentId,
    details: safeDetails,
    timestamp,
    previousHash,
    eventHash,
  };

  if (session) {
    const created = await AuditLog.create([payload], { session });
    return Array.isArray(created) ? created[0] : created;
  }

  return AuditLog.create(payload);
}

async function writeWithTransactionOrRetry(eventInput) {
  const canUseSession =
    mongoose.connection.readyState === 1 && typeof mongoose.startSession === 'function';

  for (let attempt = 0; attempt < MAX_CONCURRENCY_RETRIES; attempt += 1) {
    if (canUseSession) {
      const dbSession = await mongoose.startSession();
      try {
        let createdRecord = null;
        await dbSession.withTransaction(async () => {
          createdRecord = await createAuditRecordAttempt(eventInput, dbSession);
        });
        return createdRecord;
      } catch (err) {
        const isTxUnsupported =
          err &&
          (err.code === 20 ||
            /transaction numbers are only allowed on a replica set/i.test(err.message || ''));

        if (isTxUnsupported) {
          // Fall back to unique-index protected optimistic write on standalone MongoDB
          try {
            return await createAuditRecordAttempt(eventInput, null);
          } catch (fallbackErr) {
            if (fallbackErr && fallbackErr.code === 11000 && attempt < MAX_CONCURRENCY_RETRIES - 1) {
              continue;
            }
            throw fallbackErr;
          }
        }

        if (err && err.code === 11000 && attempt < MAX_CONCURRENCY_RETRIES - 1) {
          continue;
        }
        throw err;
      } finally {
        await dbSession.endSession();
      }
    }

    try {
      return await createAuditRecordAttempt(eventInput, null);
    } catch (err) {
      if (err && err.code === 11000 && attempt < MAX_CONCURRENCY_RETRIES - 1) {
        continue;
      }
      throw err;
    }
  }

  throw new AppError(
    'Failed to append audit event due to concurrent chain contention.',
    500,
    'AUDIT_WRITE_FAILED'
  );
}

/**
 * Appends a tamper-evident audit event to the HMAC-SHA256 chain.
 * Serialized and backed by unique sequence/previousHash constraints so concurrent
 * writes cannot fork the chain. Rejects on failure so callers fail securely.
 */
async function recordAuditEvent({ actorId = null, action, documentId = null, details = {} }) {
  if (!AUDIT_ACTIONS.includes(action)) {
    throw new AppError(`Invalid audit action: ${action}`, 500, 'INVALID_AUDIT_ACTION');
  }

  return enqueueAuditWrite(() =>
    writeWithTransactionOrRetry({
      actorId,
      action,
      documentId,
      details,
    })
  );
}

/**
 * Verifies sequence continuity, previousHash linkage, timestamp monotonicity,
 * and HMAC-SHA256 integrity across an ordered array of audit events.
 */
function verifyAuditChain(events, hmacSecret = getAuditHmacSecret()) {
  const issues = [];

  for (let i = 0; i < events.length; i += 1) {
    const event = events[i];
    const expectedSequence = i + 1;

    if (event.sequence !== expectedSequence) {
      issues.push({
        sequence: event.sequence,
        reason: 'SEQUENCE_GAP',
        message: `Expected sequence ${expectedSequence} but found ${event.sequence}.`,
      });
    }

    const expectedPrevHash = i === 0 ? GENESIS_HASH : events[i - 1].eventHash;
    if (event.previousHash !== expectedPrevHash) {
      issues.push({
        sequence: event.sequence,
        reason: 'BROKEN_PREVIOUS_HASH',
        message: `Previous hash mismatch at sequence ${event.sequence}.`,
      });
    }

    if (i > 0 && new Date(event.timestamp) < new Date(events[i - 1].timestamp)) {
      issues.push({
        sequence: event.sequence,
        reason: 'TIMESTAMP_OUT_OF_ORDER',
        message: `Timestamp regression detected at sequence ${event.sequence}.`,
      });
    }

    const expectedHash = computeEventHash(
      {
        sequence: event.sequence,
        actorId: event.actorId && event.actorId._id ? event.actorId._id : event.actorId,
        action: event.action,
        documentId: event.documentId,
        details: event.details,
        timestamp: event.timestamp,
        previousHash: event.previousHash,
      },
      hmacSecret
    );

    if (!hashesEqual(event.eventHash, expectedHash)) {
      issues.push({
        sequence: event.sequence,
        reason: 'HASH_MISMATCH',
        message: `HMAC signature verification failed at sequence ${event.sequence}.`,
      });
    }
  }

  return {
    valid: issues.length === 0,
    totalEventsChecked: events.length,
    issues,
  };
}

/**
 * Enforces explicit server-side authorization for reading or verifying a
 * document's audit history: only the document owner or a server-verified admin.
 */
async function authorizeAuditAccess({ documentId, user, attemptedAction }) {
  if (!user || !user._id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED');
  }

  if (!documentId || !mongoose.Types.ObjectId.isValid(String(documentId))) {
    throw new AppError('Invalid document ID.', 400, 'INVALID_DOCUMENT_ID');
  }

  const doc = await Document.findById(documentId);
  const isAdmin = user.role === 'admin';

  if (isAdmin) {
    return doc;
  }

  if (!doc) {
    throw new AppError('Document not found.', 404, 'DOCUMENT_NOT_FOUND');
  }

  if (String(doc.ownerId) === String(user._id)) {
    return doc;
  }

  await recordAuditEvent({
    actorId: user._id,
    action: 'ACCESS_DENIED',
    documentId: doc._id,
    details: {
      attemptedAction,
      reason: 'forbidden',
    },
  });

  throw new AppError(
    'You do not have permission to access audit logs for this document.',
    403,
    'FORBIDDEN'
  );
}

/**
 * Returns chronological audit history for an authorized document.
 */
async function getDocumentAuditLogs({ documentId, user }) {
  const doc = await authorizeAuditAccess({
    documentId,
    user,
    attemptedAction: 'audit_read',
  });

  const logs = await AuditLog.find({ documentId })
    .populate('actorId', 'name email')
    .sort({ sequence: 1 });

  return {
    document: doc
      ? {
          id: String(doc._id),
          originalName: doc.originalName,
        }
      : {
          id: String(documentId),
          originalName: null,
        },
    logs: logs.map(toSafeAuditLog),
  };
}

/**
 * Verifies the entire append-only HMAC-SHA256 audit chain after authorizing
 * the caller against the target document, without leaking other tenants' metadata.
 */
async function verifyDocumentAuditLogs({ documentId, user }) {
  await authorizeAuditAccess({
    documentId,
    user,
    attemptedAction: 'audit_verify',
  });

  const allEvents = await AuditLog.find({}).sort({ sequence: 1 });
  const result = verifyAuditChain(allEvents);
  const documentEventsCount = allEvents.filter(
    (entry) => entry.documentId && String(entry.documentId) === String(documentId)
  ).length;

  return {
    ...result,
    documentEventsCount,
    verifiedAt: new Date().toISOString(),
  };
}

module.exports = {
  GENESIS_HASH,
  sanitizeAuditDetails,
  computeEventHash,
  recordAuditEvent,
  verifyAuditChain,
  getDocumentAuditLogs,
  verifyDocumentAuditLogs,
};
