const mongoose = require("mongoose");

// A registration waiting for e-mail confirmation. The e-mailed token is random; only its
// SHA-256 is stored, and the password is stored as a bcrypt hash. Nothing sensitive travels
// inside the link (the tutorial put the PLAINTEXT password inside a signed-not-encrypted JWT).
const schema = new mongoose.Schema({
  kind: { type: String, enum: ["user", "seller"], required: true },
  email: { type: String, required: true },
  tokenHash: { type: String, required: true, unique: true },
  data: { type: Object, required: true },
  createdAt: { type: Date, default: Date.now, expires: 15 * 60 }, // Mongo TTL index: auto-deleted after 15 min
});
schema.index({ kind: 1, email: 1 }, { unique: true });

module.exports = mongoose.model("PendingRegistration", schema);
