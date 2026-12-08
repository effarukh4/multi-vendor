process.env.NODE_ENV = "PRODUCTION";
process.env.JWT_SECRET_KEY = "k".repeat(40);
process.env.CLIENT_URLS = "https://shop.example.com";
const { test } = require("node:test");
const assert = require("node:assert");
const jwt = require("jsonwebtoken");
const request = require("supertest");
const app = require("../app");
const { sign, verify } = require("../utils/jwt");
const { ttlMs, baseOptions } = require("../utils/cookies");
const validateEnv = require("../config/validateEnv");
const { publicShop } = require("../utils/publicShop");
const v = require("../utils/validate");

const ID = "64b7f0c2a1b2c3d4e5f60718";

// ---------------- tokens ----------------
test("token round-trips for the right type only", () => {
  assert.strictEqual(verify(sign(ID, "user"), "user").id, ID);
  assert.strictEqual(verify(sign(ID, "user"), "seller"), null); // buyer token is not a seller token
  assert.strictEqual(verify(sign(ID, "seller"), "user"), null);
});
test("tokens without a type claim (old format) are rejected", () => {
  const old = jwt.sign({ id: ID }, process.env.JWT_SECRET_KEY, { expiresIn: "1h" });
  assert.strictEqual(verify(old, "user"), null);
});
test("wrong secret, expired, alg=none and HS512 tokens are rejected", () => {
  assert.strictEqual(verify(jwt.sign({ id: ID, typ: "user" }, "other-secret-other-secret-other!!"), "user"), null);
  assert.strictEqual(verify(jwt.sign({ id: ID, typ: "user" }, process.env.JWT_SECRET_KEY, { expiresIn: -10 }), "user"), null);
  const none = Buffer.from('{"alg":"none","typ":"JWT"}').toString("base64url") + "." + Buffer.from(JSON.stringify({ id: ID, typ: "user" })).toString("base64url") + ".";
  assert.strictEqual(verify(none, "user"), null);
  assert.strictEqual(verify(jwt.sign({ id: ID, typ: "user" }, process.env.JWT_SECRET_KEY, { algorithm: "HS512" }), "user"), null);
});
test("a seller token in the buyer cookie is a 401", async () => {
  const res = await request(app).get("/api/v2/user/getuser").set("Cookie", [`token=${sign(ID, "seller")}`]);
  assert.strictEqual(res.status, 401);
});
test("a buyer token in the seller cookie is a 401", async () => {
  const res = await request(app).get("/api/v2/shop/getSeller").set("Cookie", [`seller_token=${sign(ID, "user")}`]);
  assert.strictEqual(res.status, 401);
});

// ---------------- cookies ----------------
test("production cookie is httpOnly + Secure + SameSite=None", () => {
  const o = baseOptions();
  assert.deepStrictEqual([o.httpOnly, o.secure, o.sameSite], [true, true, "none"]);
});
test("cookie lifetime follows JWT_EXPIRES", () => {
  assert.strictEqual(ttlMs("7d"), 7 * 86400000);
  assert.strictEqual(ttlMs("12h"), 12 * 3600000);
  assert.strictEqual(ttlMs("garbage"), 7 * 86400000);
});

// ---------------- CSRF / injection guards ----------------
test("state-changing request from a foreign Origin is blocked (403)", async () => {
  const res = await request(app).post("/api/v2/order/create-order").set("Origin", "https://evil.example").send({});
  assert.strictEqual(res.status, 403);
});
test("request from the allowed Origin reaches auth (401, not 403)", async () => {
  const res = await request(app).post("/api/v2/order/create-order").set("Origin", "https://shop.example.com").send({});
  assert.strictEqual(res.status, 401);
});
test("form-encoded bodies are not parsed (no HTML-form CSRF)", async () => {
  const res = await request(app).post("/api/v2/user/login-user").type("form").send("email=a@b.com&password=x");
  assert.strictEqual(res.status, 400); // body empty -> "provide all fields"
});
test("NoSQL operator in JSON body is rejected (400)", async () => {
  const res = await request(app).post("/api/v2/user/login-user").send({ email: { $ne: null }, password: { $ne: null } });
  assert.strictEqual(res.status, 400);
});
test("NoSQL operator in query string is rejected", async () => {
  const res = await request(app).get("/api/v2/product/get-all-products?x[$gt]=").send();
  assert.strictEqual(res.status, 400);
});
test("login with non-string credentials is rejected before the DB", async () => {
  const res = await request(app).post("/api/v2/user/login-user").send({ email: ["a"], password: 123 });
  assert.strictEqual(res.status, 400);
});
test("security headers are present (helmet)", async () => {
  const res = await request(app).get("/health");
  assert.ok(res.headers["x-content-type-options"]);
  assert.ok(!res.headers["x-powered-by"]);
});

// ---------------- validators ----------------
test("password policy", () => {
  assert.throws(() => v.password("short"), /8 characters/);
  assert.throws(() => v.password("a".repeat(80)), /72/);
  assert.strictEqual(v.password("longenough1"), "longenough1");
});
test("email normalised and validated", () => {
  assert.strictEqual(v.email("  Bob@Example.COM "), "bob@example.com");
  assert.throws(() => v.email("nope"));
  assert.throws(() => v.email({ $ne: 1 }));
});
test("only inline base64 images are accepted (no remote URLs)", () => {
  assert.ok(v.imageDataUrl("data:image/png;base64,iVBORw0KGgo="));
  assert.throws(() => v.imageDataUrl("https://evil.example/x.png"));
  assert.throws(() => v.imageDataUrl("data:text/html;base64,PHNjcmlwdD4="));
  assert.throws(() => v.imageDataUrl("data:image/svg+xml;base64,PHN2Zz4="));
});

// ---------------- data exposure ----------------
test("publicShop never exposes bank details, balance, e-mail or transactions", () => {
  const out = publicShop({ _id: ID, name: "S", description: "d", avatar: { url: "u" }, address: "a", phoneNumber: 1, zipCode: 2, createdAt: new Date(),
    email: "s@s.com", withdrawMethod: { bankAccountNumber: "123" }, availableBalance: 99, transections: [{}], password: "h", resetPasswordToken: "t" });
  for (const k of ["email", "withdrawMethod", "availableBalance", "transections", "password", "resetPasswordToken"]) assert.ok(!(k in out), k);
  assert.strictEqual(out.name, "S");
});
test("User/Shop JSON never contains password or reset tokens", () => {
  const U = require("../model/user");
  const u = new U({ name: "n", email: "a@b.co", password: "x".repeat(10), resetPasswordToken: "t", avatar: { public_id: "p", url: "u" } });
  const j = JSON.parse(JSON.stringify(u));
  assert.ok(!("password" in j) && !("resetPasswordToken" in j));
});
test("password hook does NOT re-hash on unrelated saves (tutorial bug)", async () => {
  const bcrypt = require("bcryptjs");
  const U = require("../model/user");
  const hash = await bcrypt.hash("original-pass", 10);
  const u = new U({ name: "n", email: "a@b.co", password: hash, avatar: { public_id: "p", url: "u" } });
  u.$locals.passwordHashed = true;
  const hook = U.schema.s.hooks._pres.get("save").find((h) => h.fn.toString().includes("passwordHashed")).fn;
  await hook.call(u);
  assert.strictEqual(u.password, hash); // pre-hashed value untouched
  u.$locals.passwordHashed = false;
  u.$markValid("password"); u.isModified = () => false; // simulate an avatar update
  await hook.call(u);
  assert.strictEqual(u.password, hash);
});

// ---------------- env validation ----------------
const goodEnv = () => ({
  NODE_ENV: "PRODUCTION", DB_URL: "mongodb://x", JWT_SECRET_KEY: "a".repeat(40), ACTIVATION_SECRET: "b".repeat(40),
  CLIENT_URLS: "https://shop.example.com", FRONTEND_URL: "https://shop.example.com",
  CLOUDINARY_NAME: "n", CLOUDINARY_API_KEY: "k", CLOUDINARY_API_SECRET: "s",
  STRIPE_API_KEY: "pk_live_abc", STRIPE_SECRET_KEY: "sk_live_abc", STRIPE_WEBHOOK_SECRET: "whsec_abc",
});
test("env validator accepts a good production config", () => assert.deepStrictEqual(validateEnv(goodEnv()).errors, []));
test("env validator rejects missing/short/duplicate/swapped secrets and http origins", () => {
  const bad = (patch) => validateEnv({ ...goodEnv(), ...patch }).errors.join("|");
  assert.match(bad({ JWT_SECRET_KEY: "short" }), /JWT_SECRET_KEY/);
  assert.match(bad({ ACTIVATION_SECRET: "a".repeat(40) }), /must be different/);
  assert.match(bad({ DB_URL: "" }), /DB_URL/);
  assert.match(bad({ STRIPE_API_KEY: "sk_live_abc" }), /publishable/);
  assert.match(bad({ STRIPE_SECRET_KEY: "pk_live_abc" }), /secret key/);
  assert.match(bad({ CLIENT_URLS: "http://shop.example.com" }), /https/);
  assert.match(bad({ FRONTEND_URL: "" }), /FRONTEND_URL/);
  assert.match(bad({ JWT_SECRET_KEY: "changeme".padEnd(40, "x") }), /placeholder/);
});
