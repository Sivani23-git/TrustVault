const mongoose = require('mongoose');
const { User, toSafeProfile } = require('../models/User');
const AppError = require('../utils/AppError');

/**
 * Protects routes by validating the server-side session and loading the
 * corresponding user record from MongoDB. Never trusts client-supplied IDs.
 */
async function requireAuth(req, _res, next) {
  const sessionUserId = req.session && req.session.userId;

  if (!sessionUserId || typeof sessionUserId !== 'string' || !mongoose.Types.ObjectId.isValid(sessionUserId)) {
    return next(new AppError('Authentication required.', 401, 'UNAUTHORIZED'));
  }

  const user = await User.findById(sessionUserId);
  if (!user) {
    if (req.session) {
      req.session.destroy(() => {});
    }
    return next(new AppError('Authentication required.', 401, 'UNAUTHORIZED'));
  }

  const profile = toSafeProfile(user);
  req.user = {
    ...profile,
    _id: user._id || user.id,
  };
  return next();
}

module.exports = {
  requireAuth,
};
