const ErrorHandler = require("../utils/ErrorHandler");

const allowedOrigins = () =>
  (process.env.CLIENT_URLS || "http://localhost:3000").split(",").map((s) => s.trim().replace(/\/$/, ""));

// CSRF defence. Auth cookies are SameSite=None in production, so a hostile site could make the
// browser attach them to a cross-site request. Browsers always send an Origin header on
// state-changing requests, so we refuse any whose Origin is not one of ours.
// (No Origin header = not a browser, e.g. Stripe's webhook or curl: those carry no cookies to abuse.)
exports.originGuard = (req, res, next) => {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  const origin = req.headers.origin;
  if (origin && !allowedOrigins().includes(origin.replace(/\/$/, ""))) {
    return next(new ErrorHandler("Cross-site request blocked", 403));
  }
  next();
};

// NoSQL-injection guard: a JSON body like {"email":{"$ne":null}} would otherwise reach
// Mongo as an operator. No legitimate field of this API starts with "$" or contains ".".
const bad = (obj, depth = 0) => {
  if (!obj || typeof obj !== "object") return false;
  if (depth > 12) return true; // absurdly deep payload
  for (const k of Object.keys(obj)) {
    if (k.includes("$") || k.includes(".")) return true; // also catches Express 5 flat keys like "a[$ne]"
    if (bad(obj[k], depth + 1)) return true;
  }
  return false;
};
exports.noSqlGuard = (req, res, next) => {
  if (bad(req.body) || bad(req.query) || bad(req.params)) {
    return next(new ErrorHandler("Invalid characters in request", 400));
  }
  next();
};
