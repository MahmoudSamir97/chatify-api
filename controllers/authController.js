const bcrypt = require('bcrypt');
const crypto = require('crypto');
const User = require('../models/userModel');
const generateTokenAndSetCookie = require('../utils/generateToken');
const authCookieOptions = require('../utils/cookieOptions');
const { catchAsync } = require('../utils/error-handlers/catchAsync');
const Token = require('../models/tokenModel');
const sendEmail = require('../services/sendEmail');
const verifyTemplate = require('../utils/email-templates/verifyTemplate');
const AppError = require('../utils/error-handlers/AppError');
const resetTemplate = require('../utils/email-templates/resetPasswordTemplate');

const hashPassword = (password) =>
  bcrypt.hash(password, Number(process.env.BCRYPT_SALT) || 10);

const createVerificationToken = (userId) =>
  Token.create({ userId, token: crypto.randomBytes(32).toString('hex') });

exports.signup = catchAsync(async (req, res, next) => {
  const { fullname, username, email, password } = req.body;

  const foundedUser = await User.findOne({ email });
  if (foundedUser) {
    return next(new AppError(400, 'User already exists'));
  }

  const user = await User.create({
    fullname,
    username,
    email,
    password: await hashPassword(password),
  });

  const { token } = await createVerificationToken(user._id);

  const URL = `${process.env.BASE_URL}/auth/${user._id}/verify/${token}`;

  sendEmail(user, 'Verify email', verifyTemplate, URL);

  res.status(201).json({
    message: 'Please verify your email address',
  });
});

exports.verifyEmail = catchAsync(async (req, res, next) => {
  const user = await User.findById(req.params.id);

  if (!user) return next(new AppError(400, 'Invalid link'));

  // Opening the link twice (e.g. email scanners, React StrictMode) is not an error
  if (user.isVerified)
    return res.status(200).json({ message: 'Email already verified' });

  const token = await Token.findOne({
    userId: user._id,
    token: req.params.token,
  });

  if (!token) return next(new AppError(400, 'Invalid or expired link'));

  user.isVerified = true;
  await user.save();
  await Token.findByIdAndDelete(token._id);

  res.status(200).json({
    message: 'Email verified successfully',
  });
});

exports.login = catchAsync(async (req, res, next) => {
  const { email, password } = req.body;

  if (!email || !password)
    return next(new AppError(400, 'Please provide email and password'));

  const user = await User.findOne({ email }).select(
    '+password +sessionVersion',
  );
  if (!user || !(await bcrypt.compare(password, user.password)))
    return next(new AppError(401, 'Invalid email or password'));

  if (!user.isVerified)
    return next(new AppError(401, 'Please verify your email!'));

  generateTokenAndSetCookie(user._id, user.sessionVersion ?? 0, res);
  user.sessionVersion = undefined;

  // Never send the password hash back to the client
  user.password = undefined;

  res.status(200).json({
    status: 'success',
    user,
  });
});

const digest = (token) =>
  crypto.createHash('sha256').update(token).digest('hex');
const invalidReset = () => new AppError(401, 'Invalid or expired reset link');

exports.forgetPassword = catchAsync(async (req, res, next) => {
  const { email } = req.body;
  if (typeof email !== 'string' || !email.trim())
    return next(new AppError(400, 'Please provide your email'));

  // Replace only the reset credential. Verification links have a separate store.
  const token = crypto.randomBytes(32).toString('hex');
  const user = await User.findOneAndUpdate(
    { email: email.trim() },
    {
      $set: {
        resetDigest: digest(token),
        resetExpiresAt: new Date(Date.now() + 600000),
      },
    },
  ).select('email username');
  if (user) {
    const URL = `${process.env.BASE_URL}/auth/reset-password/${user._id}/${token}`;
    sendEmail(user, 'Reset password', resetTemplate, URL);
  }
  res.status(200).json({
    status: 'success',
    message: 'If this email is registered, a reset link has been sent!',
  });
});

exports.resetPassword = catchAsync(async (req, res, next) => {
  const { id, token } = req.params;
  if (!/^[a-f0-9]{24}$/.test(id) || !/^[a-f0-9]{64}$/.test(token))
    return next(invalidReset());

  const filter = { _id: id, resetDigest: digest(token) };
  // Avoid an expensive bcrypt operation for invalid links.
  if (!(await User.exists({ ...filter, resetExpiresAt: { $gt: new Date() } })))
    return next(invalidReset());

  const password = await hashPassword(req.body.newPassword);
  // One atomic write consumes the latest unexpired link and revokes prior sessions.
  const result = await User.updateOne(
    { ...filter, resetExpiresAt: { $gt: new Date() } },
    {
      $set: { password },
      $inc: { sessionVersion: 1 },
      $unset: { resetDigest: 1, resetExpiresAt: 1 },
    },
  );
  if (!result.matchedCount) return next(invalidReset());

  req.app.get('io')?.in(id).disconnectSockets(true);
  res
    .status(200)
    .json({ status: 'success', message: 'Password updated successfully!' });
});

exports.logout = catchAsync(async (req, res, next) => {
  res.clearCookie('token', authCookieOptions());

  res.status(200).json({ message: 'Logged out successfully' });
});
