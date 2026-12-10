const AppError = require('../utils/AppError');
const { EMAIL_REGEX } = require('../models/User');

const PASSWORD_POLICY = {
  minLength: 8,
  maxLength: 72, // bcrypt silently truncates inputs longer than 72 bytes
  hasUpper: /[A-Z]/,
  hasLower: /[a-z]/,
  hasDigit: /\d/,
  hasSpecial: /[^A-Za-z0-9]/,
};

function normalizeEmail(email) {
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

function validatePasswordStrength(password) {
  if (typeof password !== 'string' || password.length < PASSWORD_POLICY.minLength) {
    return `Password must be at least ${PASSWORD_POLICY.minLength} characters long.`;
  }

  if (Buffer.byteLength(password, 'utf8') > PASSWORD_POLICY.maxLength) {
    return `Password must not exceed ${PASSWORD_POLICY.maxLength} bytes.`;
  }

  if (
    !PASSWORD_POLICY.hasUpper.test(password) ||
    !PASSWORD_POLICY.hasLower.test(password) ||
    !PASSWORD_POLICY.hasDigit.test(password) ||
    !PASSWORD_POLICY.hasSpecial.test(password)
  ) {
    return 'Password must include uppercase, lowercase, number, and special character.';
  }

  return null;
}

/**
 * Validates and normalizes registration input.
 */
function validateRegisterInput(body = {}) {
  const { name, email, password } = body;

  if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 80) {
    throw new AppError(
      'Name must be between 2 and 80 characters long.',
      400,
      'VALIDATION_ERROR'
    );
  }

  const normalizedEmail = normalizeEmail(email);
  if (!normalizedEmail || normalizedEmail.length > 254 || !EMAIL_REGEX.test(normalizedEmail)) {
    throw new AppError('Please provide a valid email address.', 400, 'VALIDATION_ERROR');
  }

  const passwordError = validatePasswordStrength(password);
  if (passwordError) {
    throw new AppError(passwordError, 400, 'WEAK_PASSWORD');
  }

  return {
    name: name.trim(),
    email: normalizedEmail,
    password,
  };
}

/**
 * Validates and normalizes login input.
 */
function validateLoginInput(body = {}) {
  const { email, password } = body;
  const normalizedEmail = normalizeEmail(email);

  if (!normalizedEmail || !EMAIL_REGEX.test(normalizedEmail)) {
    throw new AppError('Please provide a valid email address.', 400, 'VALIDATION_ERROR');
  }

  if (typeof password !== 'string' || password.length === 0) {
    throw new AppError('Password is required.', 400, 'VALIDATION_ERROR');
  }

  return {
    email: normalizedEmail,
    password,
  };
}

module.exports = {
  normalizeEmail,
  validatePasswordStrength,
  validateRegisterInput,
  validateLoginInput,
};
