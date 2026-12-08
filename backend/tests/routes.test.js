process.env.NODE_ENV = "PRODUCTION";
const { test } = require("node:test");
const assert = require("node:assert");
const { auditRoutes, PUBLIC_MUTATING_ALLOWLIST } = require("../scripts/audit-routes");
const app = require("../app");

const routes = auditRoutes(app);

test("route table was discovered", () => assert.ok(routes.length > 60, `found ${routes.length}`));

test("EVERY state-changing route has an auth guard or is explicitly allowlisted", () => {
  const open = routes.filter((r) => r.method !== "GET" && r.guards.length === 0 && !PUBLIC_MUTATING_ALLOWLIST[`${r.method} ${r.path}`]);
  assert.deepStrictEqual(open.map((r) => `${r.method} ${r.path}`), []);
});

test("every /admin* route requires isAdmin", () => {
  const bad = routes.filter((r) => /\/(admin|analytics\/admin)/.test(r.path) && !/analytics\/seller/.test(r.path) && !r.guards.includes("isAdmin"));
  assert.deepStrictEqual(bad.map((r) => `${r.method} ${r.path}`), []);
});

test("sensitive GET routes are not public", () => {
  const mustBeGuarded = ["/api/v2/user/getuser", "/api/v2/shop/getSeller", "/api/v2/user/user-info/:id", "/api/v2/order/get-all-orders/:userId", "/api/v2/order/get-seller-all-orders/:shopId", "/api/v2/message/get-all-messages/:id", "/api/v2/payment/:id", "/api/v2/notification/my"];
  for (const p of mustBeGuarded) {
    const r = routes.find((x) => x.method === "GET" && x.path === p);
    assert.ok(r && r.guards.length > 0, `${p} must be guarded`);
  }
});
