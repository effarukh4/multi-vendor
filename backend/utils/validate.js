const ErrorHandler = require("./ErrorHandler");

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const IMAGE_RE = /^data:image\/(png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_IMAGE_CHARS = 7 * 1024 * 1024; // ~5 MB of binary once base64-decoded

const str = (v) => (typeof v === "string" ? v.trim() : "");

function email(v) {
  const e = str(v).toLowerCase();
  if (!EMAIL_RE.test(e) || e.length > 254) throw new ErrorHandler("Please provide a valid email address", 400);
  return e;
}

// bcrypt only uses the first 72 bytes, so longer passwords add nothing
function password(v) {
  if (typeof v !== "string" || v.length < 8) throw new ErrorHandler("Password must be at least 8 characters", 400);
  if (Buffer.byteLength(v) > 72) throw new ErrorHandler("Password must be at most 72 bytes", 400);
  return v;
}

function text(v, field, { min = 1, max = 200 } = {}) {
  const s = str(v);
  if (s.length < min || s.length > max) throw new ErrorHandler(`${field} must be ${min}-${max} characters`, 400);
  return s;
}

// Only inline base64 images are accepted: never a remote URL (Cloudinary would fetch it).
function imageDataUrl(v, field = "image") {
  if (typeof v !== "string" || v.length > MAX_IMAGE_CHARS || !IMAGE_RE.test(v)) {
    throw new ErrorHandler(`${field} must be a PNG, JPEG, GIF or WebP image under 5 MB`, 400);
  }
  return v;
}

module.exports = { email, password, text, imageDataUrl, str };
