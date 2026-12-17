const jwt = require('jsonwebtoken');
const User = require('../models/userModel');

module.exports = async function sessionUser(token) {
  const { userId, sessionVersion = 0 } = jwt.verify(
    token,
    process.env.JWT_SECRET,
  );
  // Accounts and cookies issued before session versioning start at version zero.
  const user = await User.findById(userId).select('+sessionVersion');
  if (!user || (user.sessionVersion ?? 0) !== sessionVersion) return null;
  user.sessionVersion = undefined;
  return user;
};
