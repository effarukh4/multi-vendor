const isProd = () => process.env.NODE_ENV === "PRODUCTION";

// Cross-site (Vercel frontend -> Render API) needs SameSite=None + Secure (HTTPS).
// Locally (localhost:3000 -> localhost:8000 is same-site) Lax is safer and works over http.
const baseOptions = () => ({
  httpOnly: true, // JavaScript can never read the session cookie (XSS cannot steal it)
  secure: isProd(),
  sameSite: isProd() ? "none" : "lax",
  path: "/",
});

// "90d" / "12h" / "30m" / seconds -> milliseconds (keeps the cookie lifetime == JWT lifetime)
function ttlMs(spec = process.env.JWT_EXPIRES || "7d") {
  const m = /^(\d+)\s*([smhd])?$/.exec(String(spec).trim());
  if (!m) return 7 * 24 * 3600 * 1000;
  const n = Number(m[1]);
  return n * { s: 1000, m: 60000, h: 3600000, d: 86400000, undefined: 1000 }[m[2]];
}

exports.setAuthCookie = (res, name, token) =>
  res.cookie(name, token, { ...baseOptions(), maxAge: ttlMs() });

exports.clearAuthCookie = (res, name) => res.clearCookie(name, baseOptions());
exports.ttlMs = ttlMs;
exports.baseOptions = baseOptions;
