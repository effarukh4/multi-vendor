const crypto = require("crypto");
const Pending = require("../model/pendingRegistration");

const sha256 = (s) => crypto.createHash("sha256").update(s).digest("hex");
const TTL_MS = 15 * 60 * 1000;

const frontendUrl = () =>
  (process.env.FRONTEND_URL || (process.env.CLIENT_URLS || "http://localhost:3000").split(",")[0]).trim().replace(/\/$/, "");

// Stores the pending registration (password already hashed) and returns the random token to e-mail.
async function createPending(kind, email, data) {
  const token = crypto.randomBytes(32).toString("hex");
  await Pending.findOneAndUpdate(
    { kind, email },
    { kind, email, tokenHash: sha256(token), data, createdAt: new Date() },
    { upsert: true, setDefaultsOnInsert: true }
  );
  return token;
}

// Single-use: the record is deleted atomically, so a link can never be replayed.
async function consumePending(kind, token) {
  if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token)) return null;
  const doc = await Pending.findOneAndDelete({ kind, tokenHash: sha256(token) });
  if (!doc || Date.now() - doc.createdAt.getTime() > TTL_MS) return null;
  return doc;
}

module.exports = { createPending, consumePending, frontendUrl };
