const ErrorHandler = require("../utils/ErrorHandler");
const catchAsyncErrors = require("./catchAsyncErrors");
const { verify } = require("../utils/jwt");
const User = require("../model/user");
const Shop = require("../model/shop");

// Give middleware stable names so scripts/audit-routes.js can report what protects each route.
const named = (name, fn) => Object.defineProperty(fn, "name", { value: name });

// Loads the account behind a token and applies the "is this session still allowed?" rules:
//  - token must be valid, unexpired, HS256, and of the right type (user vs seller)
//  - account must still exist and must not be suspended (isActive === false)
//  - token must be newer than the last password change (changing a password logs out other devices)
async function accountFor(Model, token, typ) {
  const payload = verify(token, typ);
  if (!payload) return { error: new ErrorHandler("Session invalid or expired, please login again", 401) };

  const account = await Model.findById(payload.id);
  if (!account) return { error: new ErrorHandler("Account not found", 401) };
  if (account.isActive === false) return { error: new ErrorHandler("This account has been suspended", 403) };
  if (account.passwordChangedAt && payload.iat * 1000 < account.passwordChangedAt.getTime()) {
    return { error: new ErrorHandler("Password was changed, please login again", 401) };
  }
  return { account };
}

// Buyer / admin session (cookie: token)
exports.isAuthenticated = named("isAuthenticated", catchAsyncErrors(async (req, res, next) => {
  const { token } = req.cookies;
  if (!token) return next(new ErrorHandler("Please login to continue", 401));
  const { account, error } = await accountFor(User, token, "user");
  if (error) return next(error);
  req.user = account;
  next();
}));

// Seller session (cookie: seller_token)
exports.isSeller = named("isSeller", catchAsyncErrors(async (req, res, next) => {
  const { seller_token } = req.cookies;
  if (!seller_token) return next(new ErrorHandler("Please login to continue", 401));
  const { account, error } = await accountFor(Shop, seller_token, "seller");
  if (error) return next(error);
  req.seller = account;
  next();
}));

// Either session (used by chat / notifications). Sets req.actor = { id, type }.
exports.isUserOrSeller = named("isUserOrSeller", catchAsyncErrors(async (req, res, next) => {
  const { token, seller_token } = req.cookies;
  if (token) {
    const { account } = await accountFor(User, token, "user");
    if (account) {
      req.user = account;
      req.actor = { id: String(account._id), type: "user" };
      return next();
    }
  }
  if (seller_token) {
    const { account } = await accountFor(Shop, seller_token, "seller");
    if (account) {
      req.seller = account;
      req.actor = { id: String(account._id), type: "seller" };
      return next();
    }
  }
  return next(new ErrorHandler("Please login to continue", 401));
}));

// Role check; must run AFTER isAuthenticated
exports.isAdmin = (...roles) =>
  named("isAdmin", (req, res, next) => {
    if (!req.user) return next(new ErrorHandler("Please login to continue", 401));
    if (!roles.includes(req.user.role)) {
      return next(new ErrorHandler("You are not allowed to access this resource", 403));
    }
    next();
  });
