const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const { EMAIL_REGEX } = require('../models/User');
const { SHARE_PERMISSION_VALUES } = require('../models/Share');
const { normalizeEmail } = require('./auth.validator');

/**
 * Validates and normalizes POST /api/shares input.
 * Ignores any client-supplied ownerId.
 */
function validateCreateShareInput(body = {}) {
  const { documentId, recipientEmail, permission } = body;

  if (!documentId || !mongoose.Types.ObjectId.isValid(String(documentId))) {
    throw new AppError('Invalid document ID.', 400, 'INVALID_DOCUMENT_ID');
  }

  const normalizedEmail = normalizeEmail(recipientEmail);
  if (!normalizedEmail || !EMAIL_REGEX.test(normalizedEmail)) {
    throw new AppError('Please provide a valid recipient email address.', 400, 'VALIDATION_ERROR');
  }

  if (!SHARE_PERMISSION_VALUES.includes(permission)) {
    throw new AppError(
      'Invalid permission. Allowed permissions: view, download.',
      400,
      'INVALID_PERMISSION'
    );
  }

  return {
    documentId: String(documentId),
    recipientEmail: normalizedEmail,
    permission,
  };
}

function validateObjectId(id, errorMessage, errorCode) {
  if (!id || !mongoose.Types.ObjectId.isValid(String(id))) {
    throw new AppError(errorMessage, 400, errorCode);
  }
  return String(id);
}

module.exports = {
  validateCreateShareInput,
  validateObjectId,
};
