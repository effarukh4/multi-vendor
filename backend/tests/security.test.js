// Verifies anonymous requests are rejected BEFORE any database access.
process.env.NODE_ENV = "PRODUCTION";
process.env.JWT_SECRET_KEY = "test-secret";
const { test } = require("node:test");
const assert = require("node:assert");
const request = require("supertest");
const app = require("../app");

const protectedRoutes = [
  ["post", "/api/v2/order/create-order"],
  ["get", "/api/v2/order/get-all-orders/123"],
  ["get", "/api/v2/order/get-seller-all-orders/123"],
  ["put", "/api/v2/order/update-order-status/123"],
  ["put", "/api/v2/order/order-cancel/123"],
  ["put", "/api/v2/order/order-refund/123"],
  ["put", "/api/v2/order/order-refund-success/123"],
  ["get", "/api/v2/order/admin-all-orders"],
  ["post", "/api/v2/payment/process"],
  ["post", "/api/v2/payment/paypal/create"],
  ["post", "/api/v2/payment/paypal/capture"],
  ["get", "/api/v2/payment/admin-all-payments"],
  ["post", "/api/v2/product/create-product"],
  ["delete", "/api/v2/product/delete-shop-product/123"],
  ["put", "/api/v2/product/create-new-review"],
  ["post", "/api/v2/event/create-event"],
  ["delete", "/api/v2/event/delete-shop-event/123"],
  ["post", "/api/v2/message/create-new-message"],
  ["get", "/api/v2/message/get-all-messages/123"],
  ["post", "/api/v2/conversation/create-new-conversation"],
  ["put", "/api/v2/conversation/update-last-message/123"],
  ["post", "/api/v2/withdraw/create-withdraw-request"],
  ["get", "/api/v2/analytics/admin"],
  ["get", "/api/v2/analytics/seller"],
  ["get", "/api/v2/notification/my"],
  ["post", "/api/v2/category/create-category"],
];

for (const [method, url] of protectedRoutes) {
  test(`${method.toUpperCase()} ${url} rejects anonymous callers`, async () => {
    const res = await request(app)[method](url).send({});
    assert.strictEqual(res.status, 401);
  });
}

test("forged / invalid token is rejected with 401", async () => {
  const res = await request(app).get("/api/v2/order/admin-all-orders").set("Cookie", ["token=not-a-jwt"]);
  assert.strictEqual(res.status, 401);
});

test("public endpoints stay public", async () => {
  assert.strictEqual((await request(app).get("/health")).status, 200);
});

test("stripe webhook rejects an unsigned call", async () => {
  process.env.STRIPE_SECRET_KEY = "sk_test_dummy";
  process.env.STRIPE_WEBHOOK_SECRET = "whsec_dummy";
  const res = await request(app).post("/api/v2/payment/stripe/webhook").set("Content-Type", "application/json").send("{}");
  assert.strictEqual(res.status, 400);
});

test("CORS: unknown origin gets no allow-origin header", async () => {
  const res = await request(app).get("/health").set("Origin", "https://evil.example");
  assert.ok(!res.headers["access-control-allow-origin"] || res.headers["access-control-allow-origin"] !== "https://evil.example");
});
