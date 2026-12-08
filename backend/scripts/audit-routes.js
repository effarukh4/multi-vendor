// Lists every registered route with the auth middleware that protects it.
//   node scripts/audit-routes.js          -> table
// Also used by tests/routes.test.js to fail the build if a mutating route is left open.
process.env.NODE_ENV = process.env.NODE_ENV || "PRODUCTION";
const AUTH = ["isAuthenticated", "isSeller", "isUserOrSeller", "isAdmin"];

function collect(app) {
  const out = [];
  for (const { path: prefix, router } of app.locals.mounts) {
    for (const layer of router.stack) {
      if (!layer.route) continue;
      const names = layer.route.stack.map((l) => l.name);
      for (const method of Object.keys(layer.route.methods)) {
        out.push({ method: method.toUpperCase(), path: prefix + layer.route.path, guards: names.filter((n) => AUTH.includes(n)) });
      }
    }
  }
  return out;
}

const auditRoutes = (app) => collect(app);

// Routes that are intentionally reachable without a session, and why.
const PUBLIC_MUTATING_ALLOWLIST = {
  "POST /api/v2/user/create-user": "registration (rate limited, e-mail verified)",
  "POST /api/v2/user/activation": "single-use e-mail token",
  "POST /api/v2/user/login-user": "login (rate limited)",
  "POST /api/v2/shop/create-shop": "registration (rate limited, e-mail verified)",
  "POST /api/v2/shop/activation": "single-use e-mail token",
  "POST /api/v2/shop/login-shop": "login (rate limited)",
  "POST /api/v2/payment/stripe/webhook": "authenticated by Stripe signature",
};

module.exports = { auditRoutes, PUBLIC_MUTATING_ALLOWLIST };

if (require.main === module) {
  require("dotenv").config({ path: "config/.env", quiet: true });
  const rows = auditRoutes(require("../app")).sort((a, b) => a.path.localeCompare(b.path));
  const w = Math.max(...rows.map((r) => (r.method + " " + r.path).length));
  for (const r of rows) {
    const key = `${r.method} ${r.path}`;
    const g = r.guards.length ? r.guards.join(" + ") : r.method === "GET" ? "public (read)" : PUBLIC_MUTATING_ALLOWLIST[key] ? "public (allowlisted)" : "!! UNPROTECTED !!";
    console.log(key.padEnd(w + 2) + g);
  }
}
