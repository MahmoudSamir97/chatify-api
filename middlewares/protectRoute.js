const sessionUser = require('../utils/session');
const { catchAsync } = require('../utils/error-handlers/catchAsync.js');
const AppError = require('../utils/error-handlers/AppError.js');

const protectRoute = catchAsync(async (req, res, next) => {
  const token = req.cookies.token;

  if (!token)
    return next(new AppError(401, 'Unauthorized - No Token Provided'));

  const user = await sessionUser(token);
  if (!user)
    return next(
      new AppError(401, 'Your session has ended. Please sign in again.'),
    );

  req.user = user;

  next();
});

module.exports = protectRoute;
