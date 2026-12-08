if (process.env.NODE_ENV !== "PRODUCTION") {
  require("dotenv").config({ path: "config/.env", quiet: true });
}

const express = require("express");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const cookieParser = require("cookie-parser");
const cors = require("cors");
const ErrorHandler = require("./middleware/error");
const { originGuard, noSqlGuard } = require("./middleware/security");

const app = express();
app.set("trust proxy", 1); // behind Render/Vercel proxies

app.use(helmet());

// Allowed browser origins, comma separated. e.g. https://shop.vercel.app,http://localhost:3000
const allowed = (process.env.CLIENT_URLS || "http://localhost:3000").split(",").map((s) => s.trim());
app.use(
  cors({
    // unknown origins simply get no CORS headers (browser blocks the response); originGuard below 403s writes
    origin: (origin, cb) => cb(null, !origin || allowed.includes(origin)),
    credentials: true,
  })
);

// Stripe webhook needs the RAW body for signature verification (must precede express.json)
app.use("/api/v2/payment/stripe/webhook", express.raw({ type: "application/json" }));

// JSON only. The urlencoded parser was removed on purpose: HTML forms on a hostile site can
// only send urlencoded/multipart/text, so with JSON-only parsing they cannot forge API calls.
app.use(express.json({ limit: process.env.BODY_LIMIT || "15mb" }));
app.use(cookieParser());
app.use((req, res, next) => { if (req.body === undefined || req.body === null) req.body = {}; next(); }); // Express 5: body is undefined unless JSON

app.use("/api/v2", originGuard); // CSRF: refuse state-changing requests from foreign origins
app.use("/api/v2", noSqlGuard);  // NoSQL operator injection ($ne, $gt ...)

const limiter = (limit, windowMs = 15 * 60 * 1000) =>
  rateLimit({ windowMs, limit, skip: () => process.env.RATE_LIMIT_DISABLED === "true", standardHeaders: true, legacyHeaders: false, message: { success: false, message: "Too many requests, try again later" } });

app.use("/api/v2", limiter(600, 60 * 1000)); // generic ceiling per IP
// credential + e-mail-sending endpoints
app.use(
  ["/api/v2/user/login-user", "/api/v2/shop/login-shop", "/api/v2/user/create-user", "/api/v2/shop/create-shop", "/api/v2/user/activation", "/api/v2/shop/activation", "/api/v2/user/update-user-password"],
  limiter(30)
);
app.use("/api/v2/payment", limiter(60));            // payment creation / capture
app.use("/api/v2/coupon/get-coupon-value", limiter(30, 60 * 1000)); // coupon-name guessing

app.get("/health", (req, res) => res.status(200).json({ status: "ok", time: new Date().toISOString() }));

// routes (registered through mount() so the audit script can list them)
app.locals.mounts = [];
const mount = (path, router) => { app.locals.mounts.push({ path, router }); app.use(path, router); };
mount("/api/v2/user", require("./controller/user"));
mount("/api/v2/conversation", require("./controller/conversation"));
mount("/api/v2/message", require("./controller/message"));
mount("/api/v2/order", require("./controller/order"));
mount("/api/v2/shop", require("./controller/shop"));
mount("/api/v2/product", require("./controller/product"));
mount("/api/v2/event", require("./controller/event"));
mount("/api/v2/coupon", require("./controller/coupounCode"));
mount("/api/v2/payment", require("./controller/payment"));
mount("/api/v2/withdraw", require("./controller/withdraw"));
mount("/api/v2/category", require("./controller/category"));
mount("/api/v2/notification", require("./controller/notification"));
mount("/api/v2/analytics", require("./controller/analytics"));

app.use(ErrorHandler);

module.exports = app;
