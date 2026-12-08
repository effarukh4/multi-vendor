// =====================================================================================
//  check.test.js  -  END-TO-END CHECK OF THE WHOLE MARKETPLACE (real app + real MongoDB)
//  Registers buyers/sellers/admin, adds products, shops across several sellers, pays with
//  COD / Stripe / PayPal, ships, cancels, refunds, reviews, chats, withdraws, administers.
//  Run:  npm run check          (needs MongoDB:  TEST_DB_URL=mongodb://127.0.0.1:27017)
// =====================================================================================
const { describe, it, before, after } = require("node:test");
const assert = require("node:assert");
const crypto = require("crypto");
const H = require("./e2e/harness");
const { gw, mails, uploads, PNG, address } = H;
const Order = require("../model/order");
const Payment = require("../model/payment");
const Product = require("../model/product");
const Shop = require("../model/shop");
const Notification = require("../model/notification");
const Pending = require("../model/pendingRegistration");
const Stripe = require("stripe");

const API = "/api/v2";
const money = (n) => Math.round(n * 100) / 100;
const expectStatus = (res, status, label = "") =>
  assert.strictEqual(res.status, status, `${label} expected ${status} got ${res.status}: ${JSON.stringify(res.body).slice(0, 300)}`);
const cartOf = (...pairs) => pairs.map(([p, qty]) => ({ _id: String(p._id), qty }));

let HAVE_DB = false;
let admin, sellerA, sellerB, buyer, buyer2;
let pA1, pA2, pB1;

before(async () => {
  HAVE_DB = await H.dbAvailable();
  if (!HAVE_DB) {
    if (process.env.CHECK_REQUIRE_DB) throw new Error("MongoDB is not reachable. Start one or set TEST_DB_URL=mongodb://127.0.0.1:27017");
    console.warn("\n  !! MongoDB not reachable - end-to-end checks are SKIPPED (npm run check makes this a failure).\n");
    return;
  }
  await H.connect();
});
after(async () => { if (HAVE_DB) await H.disconnect(); });
const guard = (name, fn) => it(name, { skip: false }, async (t) => { if (!HAVE_DB) return t.skip("no MongoDB"); await fn(t); });

// ------------------------------------------------------------------------------------
describe("1. Registration, activation and login", () => {
  guard("rejects weak password, bad e-mail, remote avatar URL, missing fields", async () => {
    const a = H.agent();
    const base = { name: "X", email: "x1@test.com", password: "Passw0rd!x", avatar: PNG };
    expectStatus(await a.post(`${API}/user/create-user`).send({ ...base, password: "short" }), 400, "weak pw");
    expectStatus(await a.post(`${API}/user/create-user`).send({ ...base, email: "not-an-email" }), 400, "email");
    expectStatus(await a.post(`${API}/user/create-user`).send({ ...base, avatar: "https://evil.example/a.png" }), 400, "remote avatar");
    expectStatus(await a.post(`${API}/user/create-user`).send({ ...base, avatar: "data:image/svg+xml;base64,PHN2Zz4=" }), 400, "svg");
    expectStatus(await a.post(`${API}/user/create-user`).send({ ...base, name: "" }), 400, "name");
    expectStatus(await a.post(`${API}/shop/create-shop`).send({ name: "S", email: "s1@test.com", password: "Passw0rd!x", avatar: PNG, address: "a", phoneNumber: "abc", zipCode: 1 }), 400, "shop phone");
  });

  guard("activation e-mail has a random single-use token, never the password", async () => {
    const a = H.agent();
    const email = "tokencheck@test.com";
    expectStatus(await a.post(`${API}/user/create-user`).send({ name: "T", email, password: "Secret#Pass1", avatar: PNG }), 201);
    const mail = mails[mails.length - 1];
    assert.ok(mail.text.includes("http://localhost:3000/activation/"), "uses FRONTEND_URL");
    assert.ok(!mail.text.includes("Secret#Pass1"), "password must not be in the e-mail");
    const token = /activation\/([a-f0-9]{64})/.exec(mail.text)[1];
    const pending = await Pending.findOne({ email });
    assert.ok(pending.data.passwordHash.startsWith("$2"), "stored as bcrypt hash");
    assert.ok(!JSON.stringify(pending).includes("Secret#Pass1"));
    assert.notStrictEqual(pending.tokenHash, token, "only the hash of the token is stored");

    expectStatus(await a.post(`${API}/user/activation`).send({ activation_token: "f".repeat(64) }), 400, "wrong token");
    expectStatus(await a.post(`${API}/user/activation`).send({ activation_token: { $ne: null } }), 400, "operator token");
    const ok = await a.post(`${API}/user/activation`).send({ activation_token: token });
    expectStatus(ok, 201, "activation");
    assert.ok(!("token" in ok.body), "session token must not be in the JSON body");
    const cookie = ok.headers["set-cookie"].join(";");
    assert.match(cookie, /token=/); assert.match(cookie, /HttpOnly/i);
    expectStatus(await a.post(`${API}/user/activation`).send({ activation_token: token }), 400, "replay");
  });

  guard("expired activation link is refused", async () => {
    const a = H.agent();
    expectStatus(await a.post(`${API}/user/create-user`).send({ name: "E", email: "expired@test.com", password: "Passw0rd!x", avatar: PNG }), 201);
    const token = /activation\/([a-f0-9]{64})/.exec(mails[mails.length - 1].text)[1];
    await Pending.updateOne({ email: "expired@test.com" }, { createdAt: new Date(Date.now() - 20 * 60 * 1000) });
    expectStatus(await a.post(`${API}/user/activation`).send({ activation_token: token }), 400);
  });

  guard("duplicate e-mail (any letter case) is refused after activation", async () => {
    buyer = await H.registerBuyer("Alice Buyer");
    const r = await H.agent().post(`${API}/user/create-user`).send({ name: "Dup", email: buyer.email.toUpperCase(), password: "Passw0rd!x", avatar: PNG });
    expectStatus(r, 400);
  });

  guard("login: correct, wrong password and unknown user give the same error", async () => {
    const a = H.agent();
    expectStatus(await a.post(`${API}/user/login-user`).send({ email: buyer.email, password: buyer.password }), 200);
    const wrong = await H.agent().post(`${API}/user/login-user`).send({ email: buyer.email, password: "WrongPass123" });
    const none = await H.agent().post(`${API}/user/login-user`).send({ email: "nobody@test.com", password: "WrongPass123" });
    expectStatus(wrong, 401); expectStatus(none, 401);
    assert.strictEqual(wrong.body.message, none.body.message, "no account enumeration");
    expectStatus(await H.agent().post(`${API}/user/login-user`).send({ email: buyer.email.toUpperCase(), password: buyer.password }), 200, "case-insensitive");
  });

  guard("session: getuser works, response never contains password; logout clears it", async () => {
    const r = await buyer.agent.get(`${API}/user/getuser`);
    expectStatus(r, 200);
    assert.ok(!JSON.stringify(r.body).includes("password"));
    const out = H.agent(); await out.post(`${API}/user/login-user`).send({ email: buyer.email, password: buyer.password });
    expectStatus(await out.get(`${API}/user/logout`), 200);
    expectStatus(await out.get(`${API}/user/getuser`), 401, "after logout");
  });

  guard("password change: needs old password, policy enforced, OTHER devices logged out, this one stays in", async () => {
    const u = await H.registerBuyer("PwChanger");
    const other = H.agent(); await other.post(`${API}/user/login-user`).send({ email: u.email, password: u.password });
    expectStatus(await other.get(`${API}/user/getuser`), 200);
    expectStatus(await u.agent.put(`${API}/user/update-user-password`).send({ oldPassword: "nope", newPassword: "NewPassw0rd!", confirmPassword: "NewPassw0rd!" }), 400, "bad old");
    expectStatus(await u.agent.put(`${API}/user/update-user-password`).send({ oldPassword: u.password, newPassword: "short", confirmPassword: "short" }), 400, "weak");
    expectStatus(await u.agent.put(`${API}/user/update-user-password`).send({ oldPassword: u.password, newPassword: "NewPassw0rd!", confirmPassword: "different" }), 400, "mismatch");
    await new Promise((r) => setTimeout(r, 1100)); // iat has 1-second resolution
    const ok = await u.agent.put(`${API}/user/update-user-password`).send({ oldPassword: u.password, newPassword: "NewPassw0rd!", confirmPassword: "NewPassw0rd!" });
    expectStatus(ok, 200); assert.strictEqual(ok.body.message, "Password updated successfully!");
    expectStatus(await u.agent.get(`${API}/user/getuser`), 200, "this device stays logged in");
    expectStatus(await other.get(`${API}/user/getuser`), 401, "other device must be logged out");
    expectStatus(await H.agent().post(`${API}/user/login-user`).send({ email: u.email, password: "NewPassw0rd!" }), 200, "new pw works");
    expectStatus(await H.agent().post(`${API}/user/login-user`).send({ email: u.email, password: u.password }), 401, "old pw dead");
  });

  guard("profile: update info is bound to the session user; unrelated saves keep the password working", async () => {
    const u = await H.registerBuyer("Profile");
    const victim = await H.registerBuyer("Victim");
    // trying to edit someone else by e-mail (tutorial bug) must not touch them
    const r = await u.agent.put(`${API}/user/update-user-info`).send({ email: victim.email, password: u.password, name: "Hacked", phoneNumber: 123 });
    expectStatus(r, 400, "email already in use");
    expectStatus(await u.agent.put(`${API}/user/update-user-info`).send({ email: u.email, password: "wrongwrong", name: "N", phoneNumber: 1 }), 400, "bad pw");
    expectStatus(await u.agent.put(`${API}/user/update-user-info`).send({ email: u.email, password: u.password, name: "Renamed", phoneNumber: 3001234567 }), 200);
    // avatar update + address add trigger save() without a password change (tutorial re-hashed the password here!)
    expectStatus(await u.agent.put(`${API}/user/update-avatar`).send({ avatar: PNG }), 200);
    expectStatus(await u.agent.put(`${API}/user/update-user-addresses`).send({ ...address }), 200);
    expectStatus(await u.agent.put(`${API}/user/update-user-addresses`).send({ ...address }), 400, "duplicate address type");
    expectStatus(await H.agent().post(`${API}/user/login-user`).send({ email: u.email, password: u.password }), 200, "login STILL works after unrelated saves");
    expectStatus(await u.agent.put(`${API}/user/update-avatar`).send({ avatar: "https://evil.example/x.png" }), 400);
    const me = (await u.agent.get(`${API}/user/getuser`)).body.user;
    assert.strictEqual(me.name, "Renamed"); assert.strictEqual(me.addresses.length, 1);
    expectStatus(await u.agent.delete(`${API}/user/delete-user-address/${me.addresses[0]._id}`), 200);
    const vic = (await victim.agent.get(`${API}/user/getuser`)).body.user;
    assert.strictEqual(vic.name, "Victim");
  });

  guard("user-info is login-only and exposes just id/name/avatar", async () => {
    expectStatus(await H.agent().get(`${API}/user/user-info/${buyer.id}`), 401);
    const r = await buyer.agent.get(`${API}/user/user-info/${buyer.id}`);
    expectStatus(r, 200);
    assert.deepStrictEqual(Object.keys(r.body.user).sort(), ["_id", "avatar", "name"]);
  });
});

// ------------------------------------------------------------------------------------
describe("2. Sellers and stores", () => {
  guard("seller registers, activates, logs in; seller cookie != buyer cookie", async () => {
    sellerA = await H.registerSeller("Alpha Store");
    sellerB = await H.registerSeller("Beta Store");
    expectStatus(await sellerA.agent.get(`${API}/shop/getSeller`), 200);
    expectStatus(await buyer.agent.get(`${API}/shop/getSeller`), 401, "buyer is not a seller");
    expectStatus(await sellerA.agent.get(`${API}/user/getuser`), 401, "seller is not a buyer");
    const bad = await H.agent().post(`${API}/shop/login-shop`).send({ email: sellerA.email, password: "nope-nope-1" });
    expectStatus(bad, 401);
  });

  guard("shop profile can be updated and validated", async () => {
    expectStatus(await sellerA.agent.put(`${API}/shop/update-seller-info`).send({ name: "", address: "x", phoneNumber: 1, zipCode: 1 }), 400);
    const r = await sellerA.agent.put(`${API}/shop/update-seller-info`).send({ name: "Alpha Store", description: "We sell widgets", address: "1 Market St", phoneNumber: 5551234567, zipCode: 12345 });
    expectStatus(r, 200); assert.strictEqual(r.body.shop.description, "We sell widgets");
    expectStatus(await sellerA.agent.put(`${API}/shop/update-shop-avatar`).send({ avatar: PNG }), 200);
    const up = uploads.destroyed.length;
    expectStatus(await sellerA.agent.put(`${API}/shop/update-shop-avatar`).send({ avatar: PNG }), 200);
    assert.ok(uploads.destroyed.length > up, "old avatar removed from Cloudinary after the new one uploaded");
  });

  guard("withdraw method is whitelisted; PUBLIC shop page leaks nothing private", async () => {
    const r = await sellerA.agent.put(`${API}/shop/update-payment-methods`).send({
      withdrawMethod: { bankName: "HBL", bankCountry: "PK", bankSwiftCode: 1234, bankAccountNumber: 998877, bankHolderName: "Alpha", bankAddress: "Lahore", evil: "<script>" } });
    expectStatus(r, 200);
    assert.ok(!("evil" in r.body.seller.withdrawMethod));
    const pub = await H.agent().get(`${API}/shop/get-shop-info/${sellerA.id}`);
    expectStatus(pub, 200);
    const text = JSON.stringify(pub.body);
    for (const secret of ["withdrawMethod", "availableBalance", "transections", "bankAccountNumber", "998877", sellerA.email]) assert.ok(!text.includes(secret), `public shop leaks ${secret}`);
    assert.strictEqual(pub.body.shop.name, "Alpha Store");
    expectStatus(await H.agent().get(`${API}/shop/get-shop-info/64b7f0c2a1b2c3d4e5f60718`), 404);
  });
});

// ------------------------------------------------------------------------------------
describe("3. Products", () => {
  guard("seller adds products; they appear publicly with a clean shop snapshot", async () => {
    pA1 = await H.addProduct(sellerA, { name: "Alpha Phone", discountPrice: 100, stock: 10 });
    pA2 = await H.addProduct(sellerA, { name: "Alpha Case", discountPrice: 30, stock: 3 });
    pB1 = await H.addProduct(sellerB, { name: "Beta Laptop", discountPrice: 50, stock: 10 });
    assert.strictEqual(pA1.shopId, sellerA.id);
    assert.strictEqual(pA1.images.length, 1);
    assert.ok(pA1.images[0].url.startsWith("https://cdn.test/"));

    const all = await H.agent().get(`${API}/product/get-all-products`);
    expectStatus(all, 200);
    assert.ok(all.body.products.length >= 3);
    const text = JSON.stringify(all.body);
    for (const secret of ["withdrawMethod", "availableBalance", "transections", "bankAccountNumber", sellerA.email, sellerB.email]) assert.ok(!text.includes(secret), `public products leak ${secret}`);
    const mine = await H.agent().get(`${API}/product/get-all-products-shop/${sellerA.id}`);
    expectStatus(mine, 200); assert.strictEqual(mine.body.products.length, 2);
  });

  guard("validation: no image, negative price/stock, junk numbers, missing name", async () => {
    const send = (o) => sellerA.agent.post(`${API}/product/create-product`).send({ name: "N", description: "D", category: "Others", originalPrice: 5, discountPrice: 5, stock: 1, images: [PNG], ...o });
    expectStatus(await send({ images: [] }), 400, "no image");
    expectStatus(await send({ discountPrice: -1 }), 400, "negative price");
    expectStatus(await send({ stock: -5 }), 400, "negative stock");
    expectStatus(await send({ discountPrice: "abc" }), 400, "NaN price");
    expectStatus(await send({ name: "" }), 400, "no name");
    expectStatus(await send({ images: ["https://evil.example/x.png"] }), 400, "remote image");
    expectStatus(await send({ images: ["data:text/html;base64,PHNjcmlwdD4="] }), 400, "html image");
  });

  guard("only sellers can create; body cannot spoof shop/sold_out/ratings", async () => {
    expectStatus(await buyer.agent.post(`${API}/product/create-product`).send({ name: "x", images: [PNG] }), 401);
    expectStatus(await H.agent().post(`${API}/product/create-product`).send({ name: "x" }), 401);
    const p = await H.addProduct(sellerA, { shopId: sellerB.id, sold_out: 999, ratings: 5, shop: { name: "Fake" } });
    assert.strictEqual(p.shopId, sellerA.id, "shopId comes from the session");
    assert.strictEqual(p.sold_out, 0); assert.ok(!p.ratings);
    assert.notStrictEqual(p.shop.name, "Fake");
    await sellerA.agent.delete(`${API}/product/delete-shop-product/${p._id}`);
  });

  guard("delete: owner only; images removed from Cloudinary; 404 afterwards", async () => {
    const victim = await H.addProduct(sellerA, { name: "To delete" });
    expectStatus(await sellerB.agent.delete(`${API}/product/delete-shop-product/${victim._id}`), 403, "other seller");
    expectStatus(await buyer.agent.delete(`${API}/product/delete-shop-product/${victim._id}`), 401, "buyer");
    const before = uploads.destroyed.length;
    expectStatus(await sellerA.agent.delete(`${API}/product/delete-shop-product/${victim._id}`), 200);
    assert.ok(uploads.destroyed.length > before);
    expectStatus(await sellerA.agent.delete(`${API}/product/delete-shop-product/${victim._id}`), 404);
    assert.strictEqual(await Product.countDocuments({ _id: victim._id }), 0);
  });

  guard("events: seller creates and deletes own; others cannot", async () => {
    const ev = await sellerA.agent.post(`${API}/event/create-event`).send({
      name: "Winter Sale", description: "Big sale", category: "Others", start_Date: new Date(), Finish_Date: new Date(Date.now() + 86400000),
      originalPrice: 200, discountPrice: 150, stock: 5, images: [PNG], shopId: sellerB.id });
    expectStatus(ev, 201);
    assert.strictEqual(ev.body.event.shopId, sellerA.id);
    assert.ok(!JSON.stringify(ev.body).includes("withdrawMethod"));
    expectStatus(await H.agent().get(`${API}/event/get-all-events`), 200);
    expectStatus(await sellerB.agent.delete(`${API}/event/delete-shop-event/${ev.body.event._id}`), 403);
    expectStatus(await sellerA.agent.delete(`${API}/event/delete-shop-event/${ev.body.event._id}`), 200);
    expectStatus(await H.agent().post(`${API}/event/create-event`).send({}), 401);
  });
});

// ------------------------------------------------------------------------------------
describe("4. Coupons", () => {
  guard("seller creates a coupon only for own shop; bad values and foreign products rejected", async () => {
    const send = (a, o) => a.agent.post(`${API}/coupon/create-coupon-code`).send({ name: "SAVE20", value: 20, ...o });
    expectStatus(await send(buyer, {}), 401);
    expectStatus(await send(sellerA, { value: 100 }), 400, ">90%");
    expectStatus(await send(sellerA, { value: 0 }), 400, "zero");
    expectStatus(await send(sellerA, { value: "x" }), 400, "NaN");
    expectStatus(await send(sellerA, { name: "ab" }), 400, "short name");
    expectStatus(await send(sellerA, { selectedProduct: String(pB1._id) }), 400, "foreign product");
    const r = await send(sellerA, { shopId: sellerB.id });
    expectStatus(r, 201);
    assert.strictEqual(r.body.coupounCode.shopId, sellerA.id, "tutorial bug: body shopId was trusted");
    expectStatus(await send(sellerB, {}), 400, "duplicate name");
  });

  guard("public lookup returns checkout fields only; owner-only delete", async () => {
    const r = await H.agent().get(`${API}/coupon/get-coupon-value/SAVE20`);
    expectStatus(r, 200); assert.strictEqual(r.body.couponCode.value, 20);
    assert.strictEqual((await H.agent().get(`${API}/coupon/get-coupon-value/NOPE`)).body.couponCode, null);
    const mine = await sellerA.agent.get(`${API}/coupon/get-coupon/x`);
    const id = mine.body.couponCodes[0]._id;
    expectStatus(await sellerB.agent.delete(`${API}/coupon/delete-coupon/${id}`), 404, "other shop");
    expectStatus((await sellerB.agent.get(`${API}/coupon/get-coupon/x`)), 200);
    assert.strictEqual((await sellerB.agent.get(`${API}/coupon/get-coupon/x`)).body.couponCodes.length, 0);
    assert.strictEqual(await (require("../model/coupounCode")).countDocuments({ _id: id }), 1, "still exists");
  });
});

// ------------------------------------------------------------------------------------
describe("5. Checkout, pricing and multi-vendor orders (Cash on Delivery)", () => {
  let checkoutId, ordersA, ordersB;

  guard("anonymous / bad payloads are rejected", async () => {
    const body = { cart: cartOf([pA1, 1]), shippingAddress: address, paymentMethod: "Cash On Delivery" };
    expectStatus(await H.agent().post(`${API}/order/create-order`).send(body), 401);
    expectStatus(await buyer.agent.post(`${API}/order/create-order`).send({ ...body, cart: [] }), 400, "empty cart");
    expectStatus(await buyer.agent.post(`${API}/order/create-order`).send({ ...body, shippingAddress: {} }), 400, "no address");
    expectStatus(await buyer.agent.post(`${API}/order/create-order`).send({ ...body, paymentMethod: "Bitcoin" }), 400, "method");
    expectStatus(await buyer.agent.post(`${API}/order/create-order`).send({ ...body, cart: [{ _id: pA1._id, qty: 0 }] }), 400, "qty 0");
    expectStatus(await buyer.agent.post(`${API}/order/create-order`).send({ ...body, cart: [{ _id: pA1._id, qty: -2 }] }), 400, "qty -2");
    expectStatus(await buyer.agent.post(`${API}/order/create-order`).send({ ...body, cart: [{ _id: pA1._id, qty: 1.5 }] }), 400, "qty 1.5");
    expectStatus(await buyer.agent.post(`${API}/order/create-order`).send({ ...body, cart: [{ _id: pA1._id, qty: 999 }] }), 400, "qty 999");
    expectStatus(await buyer.agent.post(`${API}/order/create-order`).send({ ...body, cart: [{ _id: "64b7f0c2a1b2c3d4e5f60718", qty: 1 }] }), 409, "ghost product");
    expectStatus(await buyer.agent.post(`${API}/order/create-order`).send({ ...body, couponCode: "NOPE" }), 400, "bad coupon");
    expectStatus(await buyer.agent.post(`${API}/order/create-order`).send({ ...body, couponCode: "SAVE20", cart: cartOf([pB1, 1]) }), 400, "coupon not valid for this shop");
    assert.strictEqual((await Product.findById(pA1._id)).stock, 10, "no stock taken by failed orders");
  });

  guard("one checkout across 2 sellers => 2 orders, server prices, tampered prices ignored", async () => {
    const r = await buyer.agent.post(`${API}/order/create-order`).send({
      cart: [{ _id: pA1._id, qty: 2, discountPrice: 0.01, totalPrice: 1 }, { _id: pB1._id, qty: 2, discountPrice: 0.01 }],
      shippingAddress: address, paymentMethod: "Cash On Delivery", totalPrice: 0.02, shippingPrice: 0 });
    expectStatus(r, 201);
    assert.strictEqual(r.body.orders.length, 2);
    checkoutId = r.body.checkoutId;
    ordersA = r.body.orders.find((o) => o.shopId === sellerA.id);
    ordersB = r.body.orders.find((o) => o.shopId === sellerB.id);
    assert.strictEqual(ordersA.itemsPrice, 200); assert.strictEqual(ordersA.shippingPrice, 20); assert.strictEqual(ordersA.totalPrice, 220);
    assert.strictEqual(ordersB.itemsPrice, 100); assert.strictEqual(ordersB.totalPrice, 110);
    assert.strictEqual(ordersA.checkoutId, ordersB.checkoutId);
    assert.strictEqual(ordersA.cart[0].discountPrice, 100, "snapshot uses the DB price");
    assert.strictEqual(ordersA.status, "Processing");
    assert.strictEqual(ordersA.paymentInfo.type, "Cash On Delivery");
    assert.strictEqual(ordersA.user._id, buyer.id);
    assert.ok(!("password" in ordersA.user));
    assert.ok(!JSON.stringify(ordersA).includes("withdrawMethod"));
  });

  guard("stock reduced immediately; sold_out increased", async () => {
    const a = await Product.findById(pA1._id), b = await Product.findById(pB1._id);
    assert.strictEqual(a.stock, 8); assert.strictEqual(a.sold_out, 2);
    assert.strictEqual(b.stock, 8);
  });

  guard("buyer sees all own orders; sellers see ONLY their own; nobody sees others'", async () => {
    const mine = await buyer.agent.get(`${API}/order/get-all-orders/${buyer.id}`);
    expectStatus(mine, 200); assert.strictEqual(mine.body.orders.length, 2);
    expectStatus(await buyer.agent.get(`${API}/order/get-all-orders/${sellerA.id}`), 403, "buyer reading another id");
    const a = await sellerA.agent.get(`${API}/order/get-seller-all-orders/${sellerA.id}`);
    expectStatus(a, 200); assert.strictEqual(a.body.orders.length, 1); assert.strictEqual(a.body.orders[0].shopId, sellerA.id);
    expectStatus(await sellerA.agent.get(`${API}/order/get-seller-all-orders/${sellerB.id}`), 403, "seller reading other shop");
    expectStatus(await H.agent().get(`${API}/order/get-seller-all-orders/${sellerA.id}`), 401);
    expectStatus(await buyer.agent.get(`${API}/order/get-seller-all-orders/${sellerA.id}`), 401, "buyer cookie is not a seller");
  });

  guard("coupon discounts only its own shop; totals add up to what is charged", async () => {
    const r = await buyer.agent.post(`${API}/order/create-order`).send({
      cart: cartOf([pA1, 1], [pB1, 1]), shippingAddress: address, paymentMethod: "Cash On Delivery", couponCode: "SAVE20" });
    expectStatus(r, 201);
    const a = r.body.orders.find((o) => o.shopId === sellerA.id), b = r.body.orders.find((o) => o.shopId === sellerB.id);
    assert.strictEqual(a.discountPrice, 20); assert.strictEqual(a.totalPrice, money(100 + 10 - 20));
    assert.strictEqual(b.discountPrice, 0); assert.strictEqual(b.totalPrice, 55);
    assert.strictEqual(a.couponCode, "SAVE20");
  });

  guard("exceeding stock is refused with nothing reserved", async () => {
    const before = (await Product.findById(pA2._id)).stock;
    const r = await buyer.agent.post(`${API}/order/create-order`).send({ cart: cartOf([pA2, before + 1]), shippingAddress: address, paymentMethod: "Cash On Delivery" });
    expectStatus(r, 409);
    assert.strictEqual((await Product.findById(pA2._id)).stock, before);
  });

  guard("duplicate lines for the same product are merged before the stock check", async () => {
    const before = (await Product.findById(pA2._id)).stock; // 3
    const r = await buyer.agent.post(`${API}/order/create-order`).send({ cart: [{ _id: pA2._id, qty: 2 }, { _id: pA2._id, qty: 2 }], shippingAddress: address, paymentMethod: "Cash On Delivery" });
    expectStatus(r, 409);
    assert.strictEqual((await Product.findById(pA2._id)).stock, before);
  });
});

// ------------------------------------------------------------------------------------
describe("6. Stripe payments (server-verified)", () => {
  let intentId;
  const start = async (u, cart, extra = {}) => u.agent.post(`${API}/payment/process`).send({ cart, ...extra });

  guard("payment/process requires login and computes the amount on the server", async () => {
    expectStatus(await H.agent().post(`${API}/payment/process`).send({ cart: cartOf([pA1, 1]) }), 401);
    const r = await start(buyer, [{ _id: pA1._id, qty: 2, discountPrice: 1 }], { amount: 1 });
    expectStatus(r, 200);
    assert.strictEqual(r.body.amount, 220);
    intentId = r.body.paymentIntentId;
    assert.strictEqual(gw.intents[intentId].amount, 22000, "charged in cents, from DB prices");
    assert.strictEqual(gw.intents[intentId].metadata.userId, buyer.id);
    assert.strictEqual((await Payment.findOne({ providerId: intentId })).status, "Pending");
  });

  guard("order is refused until Stripe says the payment succeeded", async () => {
    const body = { cart: cartOf([pA1, 2]), shippingAddress: address, paymentMethod: "Stripe", paymentRef: intentId };
    expectStatus(await buyer.agent.post(`${API}/order/create-order`).send(body), 402, "not paid yet");
    gw.failStripe(intentId);
    expectStatus(await buyer.agent.post(`${API}/order/create-order`).send({ ...body, paymentRef: "pi_does_not_exist" }), 402, "unknown intent");
  });

  guard("another buyer cannot use my payment", async () => {
    buyer2 = await H.registerBuyer("Bob Buyer");
    gw.payStripe(intentId);
    const r = await buyer2.agent.post(`${API}/order/create-order`).send({ cart: cartOf([pA1, 2]), shippingAddress: address, paymentMethod: "Stripe", paymentRef: intentId });
    expectStatus(r, 402);
    assert.strictEqual(await Order.countDocuments({ paymentId: { $exists: true } }), 0);
  });

  guard("paid amount must match the cart: a cheaper/changed cart is refused", async () => {
    const r = await buyer.agent.post(`${API}/order/create-order`).send({ cart: cartOf([pA1, 1]), shippingAddress: address, paymentMethod: "Stripe", paymentRef: intentId });
    expectStatus(r, 409);
    const half = await start(buyer, cartOf([pA1, 2]));
    gw.payStripe(half.body.paymentIntentId, { amount: 100 }); // customer paid less than required
    expectStatus(await buyer.agent.post(`${API}/order/create-order`).send({ cart: cartOf([pA1, 2]), shippingAddress: address, paymentMethod: "Stripe", paymentRef: half.body.paymentIntentId }), 409, "underpayment");
  });

  guard("successful payment creates the order, records the Payment, takes stock; replay is refused", async () => {
    const stockBefore = (await Product.findById(pA1._id)).stock;
    const r = await buyer.agent.post(`${API}/order/create-order`).send({ cart: cartOf([pA1, 2]), shippingAddress: address, paymentMethod: "Stripe", paymentRef: intentId });
    expectStatus(r, 201);
    const o = r.body.orders[0];
    assert.strictEqual(o.paymentInfo.type, "Credit Card"); assert.strictEqual(o.paymentInfo.status, "succeeded");
    assert.ok(o.paidAt);
    const pay = await Payment.findOne({ providerId: intentId });
    assert.strictEqual(pay.status, "Paid"); assert.strictEqual(pay.consumed, true); assert.deepStrictEqual(pay.orderIds, [String(o._id)]);
    assert.strictEqual((await Product.findById(pA1._id)).stock, stockBefore - 2);
    expectStatus(await buyer.agent.post(`${API}/order/create-order`).send({ cart: cartOf([pA1, 2]), shippingAddress: address, paymentMethod: "Stripe", paymentRef: intentId }), 409, "replayed payment");
    assert.strictEqual((await Product.findById(pA1._id)).stock, stockBefore - 2, "replay took no extra stock");
    const mine = await buyer.agent.get(`${API}/payment/${pay._id}`);
    expectStatus(mine, 200);
    expectStatus(await buyer2.agent.get(`${API}/payment/${pay._id}`), 404, "not someone else's payment");
  });

  guard("stock sold out between payment and order => auto refund + 409", async () => {
    const lowProd = await H.addProduct(sellerA, { name: "Last one", discountPrice: 40, stock: 1 });
    const i = await start(buyer, cartOf([lowProd, 1]));
    gw.payStripe(i.body.paymentIntentId);
    await Product.updateOne({ _id: lowProd._id }, { stock: 0 }); // somebody else bought it
    const before = gw.stripeRefunds.length;
    const r = await buyer.agent.post(`${API}/order/create-order`).send({ cart: cartOf([lowProd, 1]), shippingAddress: address, paymentMethod: "Stripe", paymentRef: i.body.paymentIntentId });
    expectStatus(r, 409);
    assert.strictEqual(gw.stripeRefunds.length, before + 1, "money handed back");
    assert.strictEqual((await Payment.findOne({ providerId: i.body.paymentIntentId })).status, "Refunded");
  });

  guard("admin can refund a payment that never became an order; not one that did", async () => {
    const adm = admin || (admin = await H.makeAdmin());
    const i = await start(buyer, cartOf([pB1, 1]));
    gw.payStripe(i.body.paymentIntentId);
    const orphan = await Payment.findOne({ providerId: i.body.paymentIntentId });
    expectStatus(await buyer.agent.post(`${API}/payment/admin-refund/${orphan._id}`), 403, "buyer");
    const before = gw.stripeRefunds.length;
    expectStatus(await adm.agent.post(`${API}/payment/admin-refund/${orphan._id}`), 200);
    assert.strictEqual(gw.stripeRefunds.length, before + 1);
    expectStatus(await adm.agent.post(`${API}/payment/admin-refund/${orphan._id}`), 400, "second time");
    expectStatus(await buyer.agent.post(`${API}/order/create-order`).send({ cart: cartOf([pB1, 1]), shippingAddress: address, paymentMethod: "Stripe", paymentRef: i.body.paymentIntentId }), 409, "refunded payment can't buy anything");
    const used = await Payment.findOne({ consumed: true, provider: "stripe", refundedAmount: 0 });
    expectStatus(await adm.agent.post(`${API}/payment/admin-refund/${used._id}`), 400, "payment that owns an order");
    const unpaid = await start(buyer, cartOf([pB1, 1]));
    const up = await Payment.findOne({ providerId: unpaid.body.paymentIntentId });
    expectStatus(await adm.agent.post(`${API}/payment/admin-refund/${up._id}`), 400, "never paid");
  });

  guard("webhook: valid signature updates the payment (idempotent); bad/missing signature rejected", async () => {
    const i = await start(buyer, cartOf([pB1, 1]));
    const payload = JSON.stringify({ id: "evt_1", object: "event", type: "payment_intent.succeeded", data: { object: { id: i.body.paymentIntentId } } });
    const header = gw.webhooks.generateTestHeaderString({ payload, secret: process.env.STRIPE_WEBHOOK_SECRET });
    const post = (h, body = payload) => H.request(H.app).post(`${API}/payment/stripe/webhook`).set("Content-Type", "application/json").set("stripe-signature", h).send(body);
    expectStatus(await post("t=1,v1=deadbeef"), 400, "forged");
    expectStatus(await H.request(H.app).post(`${API}/payment/stripe/webhook`).set("Content-Type", "application/json").send(payload), 400, "no header");
    expectStatus(await post(header, payload.replace("evt_1", "evt_2")), 400, "tampered body");
    expectStatus(await post(header), 200);
    assert.strictEqual((await Payment.findOne({ providerId: i.body.paymentIntentId })).status, "Paid");
    expectStatus(await post(header), 200, "idempotent");
    const failPayload = JSON.stringify({ id: "evt_3", object: "event", type: "payment_intent.payment_failed", data: { object: { id: i.body.paymentIntentId } } });
    const fh = gw.webhooks.generateTestHeaderString({ payload: failPayload, secret: process.env.STRIPE_WEBHOOK_SECRET });
    expectStatus(await post(fh, failPayload), 200);
    assert.strictEqual((await Payment.findOne({ providerId: i.body.paymentIntentId })).status, "Paid", "a failure event cannot un-pay a paid payment");
  });
});

// ------------------------------------------------------------------------------------
describe("7. PayPal payments (server-created, server-captured)", () => {
  guard("create -> approve at PayPal -> capture -> order", async () => {
    expectStatus(await H.agent().post(`${API}/payment/paypal/create`).send({ cart: cartOf([pB1, 1]) }), 401);
    const c = await buyer2.agent.post(`${API}/payment/paypal/create`).send({ cart: [{ _id: pB1._id, qty: 2, discountPrice: 0 }] });
    expectStatus(c, 200); assert.strictEqual(c.body.amount, 110);
    const id = c.body.paypalOrderId;
    expectStatus(await buyer2.agent.post(`${API}/payment/paypal/capture`).send({ paypalOrderId: id }), 402, "not approved by payer");
    expectStatus(await buyer.agent.post(`${API}/payment/paypal/capture`).send({ paypalOrderId: id }), 404, "someone else's PayPal order");
    expectStatus(await buyer2.agent.post(`${API}/order/create-order`).send({ cart: cartOf([pB1, 2]), shippingAddress: address, paymentMethod: "Paypal", paymentRef: id }), 402, "order before capture");

    gw.approvePaypal(id);
    expectStatus(await buyer2.agent.post(`${API}/payment/paypal/capture`).send({ paypalOrderId: id }), 200);
    const o = await buyer2.agent.post(`${API}/order/create-order`).send({ cart: cartOf([pB1, 2]), shippingAddress: address, paymentMethod: "Paypal", paymentRef: id });
    expectStatus(o, 201); assert.strictEqual(o.body.orders[0].paymentInfo.type, "Paypal");
    expectStatus(await buyer2.agent.post(`${API}/order/create-order`).send({ cart: cartOf([pB1, 2]), shippingAddress: address, paymentMethod: "Paypal", paymentRef: id }), 409, "replay");
  });

  guard("capture with a different amount than ordered is marked Failed and unusable", async () => {
    const c = await buyer2.agent.post(`${API}/payment/paypal/create`).send({ cart: cartOf([pB1, 1]) });
    gw.approvePaypal(c.body.paypalOrderId, 1.0);
    expectStatus(await buyer2.agent.post(`${API}/payment/paypal/capture`).send({ paypalOrderId: c.body.paypalOrderId }), 402);
    assert.strictEqual((await Payment.findOne({ providerId: c.body.paypalOrderId })).status, "Failed");
    expectStatus(await buyer2.agent.post(`${API}/order/create-order`).send({ cart: cartOf([pB1, 1]), shippingAddress: address, paymentMethod: "Paypal", paymentRef: c.body.paypalOrderId }), 402);
  });

  guard("publishable config endpoints expose no secrets", async () => {
    const s = await H.agent().get(`${API}/payment/stripeapikey`);
    assert.strictEqual(s.body.stripeApikey, "pk_test_e2e");
    const p = await H.agent().get(`${API}/payment/paypalclientid`);
    assert.strictEqual(p.body.clientId, "paypal-client"); assert.ok(!JSON.stringify(p.body).includes("secret"));
  });
});

// ------------------------------------------------------------------------------------
describe("8. Inventory integrity (overselling)", () => {
  guard("5 buyers race for 2 units => exactly 2 orders, stock never negative", async () => {
    const hot = await H.addProduct(sellerB, { name: "Hot item", discountPrice: 10, stock: 2 });
    const racers = [];
    for (let i = 0; i < 5; i++) racers.push(await H.registerBuyer("Racer" + i));
    const results = await Promise.all(racers.map((u) => u.agent.post(`${API}/order/create-order`).send({ cart: cartOf([hot, 1]), shippingAddress: address, paymentMethod: "Cash On Delivery" })));
    const won = results.filter((r) => r.status === 201).length;
    const lost = results.filter((r) => r.status === 409).length;
    assert.strictEqual(won, 2, `winners: ${results.map((r) => r.status)}`);
    assert.strictEqual(lost, 3);
    const p = await Product.findById(hot._id);
    assert.strictEqual(p.stock, 0); assert.strictEqual(p.sold_out, 2);
    assert.strictEqual(await Order.countDocuments({ "cart._id": String(hot._id) }), 2);
  });

  guard("one buyer, many parallel carts of the same last unit => still exactly one", async () => {
    const one = await H.addProduct(sellerA, { name: "Single", discountPrice: 5, stock: 1 });
    const rs = await Promise.all(Array.from({ length: 6 }, () => buyer.agent.post(`${API}/order/create-order`).send({ cart: cartOf([one, 1]), shippingAddress: address, paymentMethod: "Cash On Delivery" })));
    assert.strictEqual(rs.filter((r) => r.status === 201).length, 1);
    assert.strictEqual((await Product.findById(one._id)).stock, 0);
  });

  guard("low-stock notification reaches the seller", async () => {
    const n = await Notification.find({ recipient: sellerA.id, type: "low_stock" });
    assert.ok(n.length >= 1);
  });
});

// ------------------------------------------------------------------------------------
describe("9. Order lifecycle: fulfilment, delivery, cancellation, refunds", () => {
  let o1, o2;
  guard("seller moves an order forward; skipping ahead ok; backwards/invalid/foreign refused", async () => {
    const created = await buyer.agent.post(`${API}/order/create-order`).send({ cart: cartOf([pA1, 1]), shippingAddress: address, paymentMethod: "Cash On Delivery" });
    o1 = created.body.orders[0];
    const put = (a, id, status) => a.agent.put(`${API}/order/update-order-status/${id}`).send({ status });
    expectStatus(await put(sellerB, o1._id, "Shipping"), 403, "other seller");
    expectStatus(await put(buyer, o1._id, "Delivered"), 401, "buyer");
    expectStatus(await put(sellerA, o1._id, "Whatever"), 400, "unknown status");
    expectStatus(await put(sellerA, o1._id, "Processing"), 400, "same status");
    expectStatus(await put(sellerA, o1._id, "Shipping"), 200);
    expectStatus(await put(sellerA, o1._id, "Transferred to delivery partner"), 400, "backwards");
    expectStatus(await put(sellerA, "64b7f0c2a1b2c3d4e5f60718", "Delivered"), 404);
    const n = await Notification.find({ recipient: buyer.id, type: "order_status" });
    assert.ok(n.some((x) => x.message.includes("Shipping")));
  });

  guard("buyer cannot cancel once shipping; can cancel while Processing => stock restored", async () => {
    expectStatus(await buyer.agent.put(`${API}/order/order-cancel/${o1._id}`), 400, "already shipping");
    const stock0 = (await Product.findById(pB1._id)).stock;
    const c = await buyer.agent.post(`${API}/order/create-order`).send({ cart: cartOf([pB1, 3]), shippingAddress: address, paymentMethod: "Cash On Delivery" });
    o2 = c.body.orders[0];
    assert.strictEqual((await Product.findById(pB1._id)).stock, stock0 - 3);
    expectStatus(await buyer2.agent.put(`${API}/order/order-cancel/${o2._id}`), 404, "not your order");
    expectStatus(await H.agent().put(`${API}/order/order-cancel/${o2._id}`), 401);
    expectStatus(await buyer.agent.put(`${API}/order/order-cancel/${o2._id}`), 200);
    assert.strictEqual((await Product.findById(pB1._id)).stock, stock0, "stock restored");
    assert.strictEqual((await Order.findById(o2._id)).status, "Cancelled");
    expectStatus(await buyer.agent.put(`${API}/order/order-cancel/${o2._id}`), 400, "double cancel");
    assert.strictEqual((await Product.findById(pB1._id)).stock, stock0, "double cancel did not restore twice");
    const put = await sellerB.agent.put(`${API}/order/update-order-status/${o2._id}`).send({ status: "Shipping" });
    expectStatus(put, 400, "cancelled orders cannot be shipped");
  });

  guard("double-click on cancel restores stock only once (atomic)", async () => {
    const stock0 = (await Product.findById(pB1._id)).stock;
    const c = await buyer.agent.post(`${API}/order/create-order`).send({ cart: cartOf([pB1, 2]), shippingAddress: address, paymentMethod: "Cash On Delivery" });
    const id = c.body.orders[0]._id;
    const rs = await Promise.all([1, 2, 3, 4].map(() => buyer.agent.put(`${API}/order/order-cancel/${id}`)));
    assert.strictEqual(rs.filter((r) => r.status === 200).length, 1);
    assert.strictEqual((await Product.findById(pB1._id)).stock, stock0);
  });

  guard("cancelling a paid order refunds it through Stripe", async () => {
    const i = await buyer.agent.post(`${API}/payment/process`).send({ cart: cartOf([pB1, 1]) });
    gw.payStripe(i.body.paymentIntentId);
    const c = await buyer.agent.post(`${API}/order/create-order`).send({ cart: cartOf([pB1, 1]), shippingAddress: address, paymentMethod: "Stripe", paymentRef: i.body.paymentIntentId });
    expectStatus(c, 201);
    const before = gw.stripeRefunds.length;
    const r = await buyer.agent.put(`${API}/order/order-cancel/${c.body.orders[0]._id}`);
    expectStatus(r, 200); assert.match(r.body.message, /refunded/);
    assert.strictEqual(gw.stripeRefunds.length, before + 1);
    assert.strictEqual(gw.stripeRefunds.at(-1).amount, 5500);
    assert.strictEqual(gw.stripeRefunds.at(-1).payment_intent, i.body.paymentIntentId);
    const pay = await Payment.findOne({ providerId: i.body.paymentIntentId });
    assert.strictEqual(pay.status, "Refunded"); assert.strictEqual(pay.refundedAmount, 55);
  });

  guard("delivery credits the seller 90% exactly once; refund request -> approve reverses everything", async () => {
    const shop0 = (await Shop.findById(sellerA.id)).availableBalance;
    const stock0 = (await Product.findById(pA1._id)).stock;
    const put = (id, status) => sellerA.agent.put(`${API}/order/update-order-status/${id}`).send({ status });
    expectStatus(await put(o1._id, "Delivered"), 200);
    const shop1 = (await Shop.findById(sellerA.id)).availableBalance;
    assert.strictEqual(money(shop1 - shop0), money(110 * 0.9));
    expectStatus(await put(o1._id, "Delivered"), 400, "cannot deliver twice");
    assert.strictEqual((await Shop.findById(sellerA.id)).availableBalance, shop1, "no double credit");
    const d = await Order.findById(o1._id);
    assert.ok(d.deliveredAt); assert.strictEqual(d.paymentInfo.status, "Succeeded");

    expectStatus(await buyer2.agent.put(`${API}/order/order-refund/${o1._id}`), 404, "not yours");
    expectStatus(await buyer.agent.put(`${API}/order/order-refund/${o1._id}`).send({ status: "Processing refund" }), 200);
    expectStatus(await buyer.agent.put(`${API}/order/order-refund/${o1._id}`), 400, "already requested");
    const r = (st, a = sellerA) => a.agent.put(`${API}/order/order-refund-success/${o1._id}`).send({ status: st });
    expectStatus(await r("Refund Success", sellerB), 403, "other seller");
    expectStatus(await r("Delivered"), 400, "wrong target status");
    expectStatus(await r("Refund Success"), 200);
    expectStatus(await r("Refund Success"), 400, "double refund");
    assert.strictEqual((await Product.findById(pA1._id)).stock, stock0 + 1, "stock back");
    assert.strictEqual((await Shop.findById(sellerA.id)).availableBalance, shop0, "balance reversed");
    assert.strictEqual((await Order.findById(o1._id)).status, "Refund Success");
  });

  guard("PayPal order: refund after delivery goes through PayPal capture refund", async () => {
    const c = await buyer2.agent.post(`${API}/payment/paypal/create`).send({ cart: cartOf([pB1, 1]) });
    gw.approvePaypal(c.body.paypalOrderId);
    await buyer2.agent.post(`${API}/payment/paypal/capture`).send({ paypalOrderId: c.body.paypalOrderId });
    const o = (await buyer2.agent.post(`${API}/order/create-order`).send({ cart: cartOf([pB1, 1]), shippingAddress: address, paymentMethod: "Paypal", paymentRef: c.body.paypalOrderId })).body.orders[0];
    await sellerB.agent.put(`${API}/order/update-order-status/${o._id}`).send({ status: "Delivered" });
    await buyer2.agent.put(`${API}/order/order-refund/${o._id}`);
    const before = gw.paypalRefunds.length;
    expectStatus(await sellerB.agent.put(`${API}/order/order-refund-success/${o._id}`).send({ status: "Refund Success" }), 200);
    assert.strictEqual(gw.paypalRefunds.length, before + 1);
    assert.strictEqual(gw.paypalRefunds.at(-1).amount, 55);
    assert.strictEqual(gw.paypalRefunds.at(-1).captureId, "CAP-" + c.body.paypalOrderId);
  });

  guard("refund only allowed for delivered orders", async () => {
    const c = await buyer.agent.post(`${API}/order/create-order`).send({ cart: cartOf([pA2, 1]), shippingAddress: address, paymentMethod: "Cash On Delivery" });
    expectStatus(await buyer.agent.put(`${API}/order/order-refund/${c.body.orders[0]._id}`), 400);
  });
});

// ------------------------------------------------------------------------------------
describe("10. Reviews and ratings", () => {
  let deliveredOrder, prod;
  guard("only a buyer with a DELIVERED order of that product can review", async () => {
    prod = await H.addProduct(sellerA, { name: "Reviewable", discountPrice: 20, stock: 9 });
    const c = await buyer.agent.post(`${API}/order/create-order`).send({ cart: cartOf([prod, 1]), shippingAddress: address, paymentMethod: "Cash On Delivery" });
    deliveredOrder = c.body.orders[0];
    const rev = (u, o = {}) => u.agent.put(`${API}/product/create-new-review`).send({ rating: 5, comment: "Great", productId: prod._id, orderId: deliveredOrder._id, ...o });
    expectStatus(await H.agent().put(`${API}/product/create-new-review`).send({}), 401);
    expectStatus(await rev(buyer), 403, "not delivered yet");
    await sellerA.agent.put(`${API}/order/update-order-status/${deliveredOrder._id}`).send({ status: "Delivered" });
    expectStatus(await rev(buyer2), 403, "someone else's order");
    expectStatus(await rev(buyer, { rating: 6 }), 400, "rating > 5");
    expectStatus(await rev(buyer, { rating: 0 }), 400, "rating < 1");
    expectStatus(await rev(buyer, { rating: 2.5 }), 400, "fraction");
    expectStatus(await rev(buyer, { productId: pB1._id }), 403, "product not in that order");
    expectStatus(await rev(buyer), 200);
  });

  guard("review is stored with the session identity; second review updates, never duplicates; average correct", async () => {
    let p = await Product.findById(prod._id);
    assert.strictEqual(p.reviews.length, 1); assert.strictEqual(p.reviews[0].user._id, buyer.id); assert.strictEqual(p.ratings, 5);
    const r = await buyer.agent.put(`${API}/product/create-new-review`).send({ rating: 3, comment: "Changed my mind", productId: prod._id, orderId: deliveredOrder._id, user: { _id: "spoof", name: "Spoof" } });
    expectStatus(r, 200);
    p = await Product.findById(prod._id);
    assert.strictEqual(p.reviews.length, 1, "no duplicate"); assert.strictEqual(p.ratings, 3);
    assert.strictEqual(p.reviews[0].user._id, buyer.id, "identity not spoofable");
    assert.strictEqual((await Order.findById(deliveredOrder._id)).cart[0].isReviewed, true);
  });
});

// ------------------------------------------------------------------------------------
describe("11. Chat (conversations and messages)", () => {
  let convo;
  guard("buyer <-> seller conversation; outsiders cannot read, write or hijack", async () => {
    const mk = (a, body) => a.agent.post(`${API}/conversation/create-new-conversation`).send(body);
    expectStatus(await mk({ agent: H.agent() }, { groupTitle: "t", userId: buyer.id, sellerId: sellerA.id }), 401);
    expectStatus(await mk(buyer2, { groupTitle: "g1", userId: buyer.id, sellerId: sellerA.id }), 403, "not a participant");
    const c = await mk(buyer, { groupTitle: "g1", userId: buyer.id, sellerId: sellerA.id });
    expectStatus(c, 201);
    convo = c.body.conversation;
    const again = await mk(sellerA, { groupTitle: "g1", userId: buyer.id, sellerId: sellerA.id });
    assert.strictEqual(String(again.body.conversation._id), String(convo._id), "same conversation reused");

    const send = (a, o) => a.agent.post(`${API}/message/create-new-message`).send({ conversationId: convo._id, text: "hello", ...o });
    expectStatus(await send(buyer, { sender: "someone-else" }), 201);
    expectStatus(await send(sellerA, { text: "hi buyer" }), 201);
    expectStatus(await send(buyer2), 404, "outsider writes");
    expectStatus(await send(sellerB), 404, "other seller writes");
    expectStatus(await send(buyer, { text: "x".repeat(2001) }), 400, "too long");
    expectStatus(await send(buyer, { images: "https://evil.example/x.png" }), 400, "remote image");
    expectStatus(await send(buyer, { images: PNG }), 201, "inline image ok");

    const msgs = await buyer.agent.get(`${API}/message/get-all-messages/${convo._id}`);
    expectStatus(msgs, 200);
    assert.ok(msgs.body.messages.length >= 3);
    assert.ok(msgs.body.messages.every((m) => [buyer.id, sellerA.id].includes(m.sender)), "sender forced to the session identity");
    expectStatus(await sellerA.agent.get(`${API}/message/get-all-messages/${convo._id}`), 200);
    expectStatus(await buyer2.agent.get(`${API}/message/get-all-messages/${convo._id}`), 404, "outsider reads");
    expectStatus(await sellerB.agent.get(`${API}/message/get-all-messages/${convo._id}`), 404);
    expectStatus(await H.agent().get(`${API}/message/get-all-messages/${convo._id}`), 401);
  });

  guard("conversation lists are private; last-message update restricted to members", async () => {
    expectStatus(await buyer.agent.get(`${API}/conversation/get-all-conversation-user/${buyer.id}`), 200);
    expectStatus(await buyer.agent.get(`${API}/conversation/get-all-conversation-user/${buyer2.id}`), 403);
    expectStatus(await sellerA.agent.get(`${API}/conversation/get-all-conversation-seller/${sellerA.id}`), 200);
    expectStatus(await sellerA.agent.get(`${API}/conversation/get-all-conversation-seller/${sellerB.id}`), 403);
    expectStatus(await buyer2.agent.put(`${API}/conversation/update-last-message/${convo._id}`).send({ lastMessage: "x", lastMessageId: "1" }), 404);
    expectStatus(await buyer.agent.put(`${API}/conversation/update-last-message/${convo._id}`).send({ lastMessage: "x", lastMessageId: "1" }), 200);
  });
});

// ------------------------------------------------------------------------------------
describe("12. Seller withdrawals", () => {
  let reqId;
  guard("cannot withdraw more than the balance; invalid amounts refused; balance decremented atomically", async () => {
    const bal = (await Shop.findById(sellerB.id)).availableBalance;
    await Shop.updateOne({ _id: sellerB.id }, { availableBalance: 200 });
    const w = (a, amount) => a.agent.post(`${API}/withdraw/create-withdraw-request`).send({ amount });
    expectStatus(await w(buyer, 10), 401);
    expectStatus(await w(sellerB, -5), 400); expectStatus(await w(sellerB, "abc"), 400); expectStatus(await w(sellerB, 0), 400);
    expectStatus(await w(sellerB, 500), 400, "more than balance");
    const rs = await Promise.all([w(sellerB, 150), w(sellerB, 150), w(sellerB, 150)]);
    assert.strictEqual(rs.filter((r) => r.status === 201).length, 1, "only one of three parallel 150s fits in 200");
    assert.strictEqual((await Shop.findById(sellerB.id)).availableBalance, 50);
    reqId = rs.find((r) => r.status === 201).body.withdraw._id;
    const wd = rs.find((r) => r.status === 201).body.withdraw;
    assert.ok(!JSON.stringify(wd).includes("withdrawMethod") && !JSON.stringify(wd).includes("availableBalance"), "snapshot is small");
  });

  guard("only admin lists/approves; approval works once", async () => {
    admin = admin || (await H.makeAdmin());
    expectStatus(await sellerB.agent.get(`${API}/withdraw/get-all-withdraw-request`), 401);
    expectStatus(await buyer.agent.put(`${API}/withdraw/update-withdraw-request/${reqId}`).send({ sellerId: sellerB.id }), 403);
    const list = await admin.agent.get(`${API}/withdraw/get-all-withdraw-request`);
    expectStatus(list, 200); assert.ok(list.body.withdraws.length >= 1);
    expectStatus(await admin.agent.put(`${API}/withdraw/update-withdraw-request/${reqId}`).send({ sellerId: sellerA.id }), 200);
    expectStatus(await admin.agent.put(`${API}/withdraw/update-withdraw-request/${reqId}`).send({}), 400, "second approval");
    const s = await Shop.findById(sellerB.id);
    assert.strictEqual(s.transections.length, 1, "recorded on the REAL seller, not the body's sellerId");
    assert.strictEqual((await Shop.findById(sellerA.id)).transections.length, 0);
  });
});

// ------------------------------------------------------------------------------------
describe("13. Admin console, analytics and moderation", () => {
  guard("admin-only routes reject buyers and sellers (403/401) and anonymous", async () => {
    for (const path of ["/user/admin-all-users", "/shop/admin-all-sellers", "/product/admin-all-products", "/event/admin-all-events", "/order/admin-all-orders", "/payment/admin-all-payments", "/analytics/admin", "/category/admin-all-categories", "/withdraw/get-all-withdraw-request"]) {
      expectStatus(await buyer.agent.get(API + path), 403, "buyer " + path);
      expectStatus(await sellerA.agent.get(API + path), 401, "seller " + path);
      expectStatus(await H.agent().get(API + path), 401, "anon " + path);
      expectStatus(await admin.agent.get(API + path), 200, "admin " + path);
    }
  });

  guard("analytics numbers match the database", async () => {
    const a = (await admin.agent.get(`${API}/analytics/admin`)).body.stats;
    assert.strictEqual(a.sellers, 2);
    assert.strictEqual(a.products, await Product.countDocuments());
    assert.strictEqual(a.orders, await Order.countDocuments());
    const delivered = await Order.aggregate([{ $match: { status: "Delivered" } }, { $group: { _id: null, t: { $sum: "$totalPrice" } } }]);
    assert.strictEqual(a.deliveredRevenue, delivered[0] ? delivered[0].t : 0);
    assert.strictEqual(a.ordersByStatus["Refund Success"], await Order.countDocuments({ status: "Refund Success" }));
    const pay = await Payment.aggregate([{ $match: { status: { $in: ["Paid", "Partially Refunded", "Refunded"] } } }, { $group: { _id: null, t: { $sum: "$amount" }, r: { $sum: "$refundedAmount" } } }]);
    assert.strictEqual(a.paymentVolume, pay[0].t); assert.strictEqual(a.refundedAmount, pay[0].r);
    assert.ok(a.paymentVolume > 0 && a.refundedAmount > 0);
    assert.strictEqual(a.netPaymentVolume, money(pay[0].t - pay[0].r));

    const s = (await sellerA.agent.get(`${API}/analytics/seller`)).body.analytics;
    assert.strictEqual(s.totalProducts, await Product.countDocuments({ shopId: sellerA.id }));
    assert.strictEqual(s.totalOrders, await Order.countDocuments({ shopId: sellerA.id }));
    assert.ok(Array.isArray(s.bestSelling) && Array.isArray(s.lowStock));
    expectStatus(await buyer.agent.get(`${API}/analytics/seller`), 401);
  });

  guard("admin payment monitor shows paid/refunded states", async () => {
    const r = await admin.agent.get(`${API}/payment/admin-all-payments`);
    const statuses = new Set(r.body.payments.map((p) => p.status));
    for (const s of ["Paid", "Refunded", "Pending"]) assert.ok(statuses.has(s), `has ${s}`);
  });

  guard("categories: public read of Active, admin CRUD, unique names", async () => {
    const mk = (b) => admin.agent.post(`${API}/category/create-category`).send(b);
    expectStatus(await buyer.agent.post(`${API}/category/create-category`).send({ name: "X" }), 403);
    const c = await mk({ name: "Gadgets", description: "d" }); expectStatus(c, 201);
    assert.ok((await mk({ name: "Gadgets" })).status >= 400, "duplicate rejected");
    assert.ok((await mk({})).status >= 400, "empty name rejected");
    await mk({ name: "Hidden", status: "Inactive" });
    const pub = (await H.agent().get(`${API}/category/get-all-categories`)).body.categories.map((x) => x.name);
    assert.ok(pub.includes("Gadgets") && !pub.includes("Hidden"));
    expectStatus(await admin.agent.put(`${API}/category/update-category/${c.body.category._id}`).send({ name: "Gadgets 2" }), 200);
    expectStatus(await admin.agent.delete(`${API}/category/delete-category/${c.body.category._id}`), 200);
    expectStatus(await admin.agent.delete(`${API}/category/delete-category/${c.body.category._id}`), 404);
  });

  guard("admin suspends a buyer => next request 403, login 403; reactivation restores access", async () => {
    const u = await H.registerBuyer("Suspendee");
    expectStatus(await u.agent.get(`${API}/user/getuser`), 200);
    expectStatus(await buyer.agent.put(`${API}/user/admin-set-status/${u.id}`).send({ isActive: false }), 403);
    expectStatus(await admin.agent.put(`${API}/user/admin-set-status/${u.id}`).send({ isActive: "no" }), 400);
    expectStatus(await admin.agent.put(`${API}/user/admin-set-status/${u.id}`).send({ isActive: false }), 200);
    expectStatus(await u.agent.get(`${API}/user/getuser`), 403, "live session blocked immediately");
    expectStatus(await H.agent().post(`${API}/user/login-user`).send({ email: u.email, password: u.password }), 403);
    expectStatus(await admin.agent.put(`${API}/user/admin-set-status/${u.id}`).send({ isActive: true }), 200);
    expectStatus(await u.agent.get(`${API}/user/getuser`), 200);
    expectStatus(await admin.agent.put(`${API}/user/admin-set-status/${admin.id}`).send({ isActive: false }), 403, "cannot suspend an admin");
  });

  guard("admin suspends a shop => its session and public page stop working", async () => {
    const s = await H.registerSeller("Shady");
    expectStatus(await s.agent.get(`${API}/shop/getSeller`), 200);
    expectStatus(await admin.agent.put(`${API}/shop/admin-set-status/${s.id}`).send({ isActive: false }), 200);
    expectStatus(await s.agent.get(`${API}/shop/getSeller`), 403);
    expectStatus(await H.agent().get(`${API}/shop/get-shop-info/${s.id}`), 404);
    expectStatus(await H.agent().post(`${API}/shop/login-shop`).send({ email: s.email, password: s.password }), 403);
  });

  guard("admin deletes users/sellers but never admins or self", async () => {
    const u = await H.registerBuyer("Doomed");
    expectStatus(await buyer.agent.delete(`${API}/user/delete-user/${u.id}`), 403);
    expectStatus(await admin.agent.delete(`${API}/user/delete-user/${u.id}`), 200);
    expectStatus(await u.agent.get(`${API}/user/getuser`), 401, "deleted user's session dies");
    expectStatus(await admin.agent.delete(`${API}/user/delete-user/${admin.id}`), 403);
    expectStatus(await admin.agent.delete(`${API}/user/delete-user/64b7f0c2a1b2c3d4e5f60718`), 404);
    const s = await H.registerSeller("Doomed shop");
    expectStatus(await admin.agent.delete(`${API}/shop/delete-seller/${s.id}`), 200);
  });
});

// ------------------------------------------------------------------------------------
describe("14. Notifications", () => {
  guard("buyer and seller get their own notifications; read-all clears; no cross-reading", async () => {
    const b = await buyer.agent.get(`${API}/notification/my`);
    expectStatus(b, 200);
    const types = new Set(b.body.notifications.map((n) => n.type));
    for (const t of ["order_placed", "order_status"]) assert.ok(types.has(t), `buyer has ${t}`);
    assert.ok(b.body.notifications.every((n) => n.recipient === buyer.id));
    const s = await sellerA.agent.get(`${API}/notification/my`);
    const stypes = new Set(s.body.notifications.map((n) => n.type));
    for (const t of ["new_order", "low_stock"]) assert.ok(stypes.has(t), `seller has ${t}`);
    assert.ok(s.body.unread > 0);
    expectStatus(await sellerA.agent.put(`${API}/notification/read-all`), 200);
    assert.strictEqual((await sellerA.agent.get(`${API}/notification/my`)).body.unread, 0);
    const first = b.body.notifications[0];
    expectStatus(await buyer2.agent.put(`${API}/notification/${first._id}/read`), 200);
    assert.strictEqual((await Notification.findById(first._id)).read, false, "someone else cannot mark my notification read");
    expectStatus(await H.agent().get(`${API}/notification/my`), 401);
  });
});

// ------------------------------------------------------------------------------------
describe("15. Hardening seen from outside", () => {
  guard("CSRF: foreign Origin blocked even with valid cookies; allowed Origin passes the guard", async () => {
    const login = await H.request(H.app).post(`${API}/user/login-user`).set("Origin", H.ORIGIN).send({ email: buyer.email, password: buyer.password });
    const cookies = login.headers["set-cookie"];
    const evil = await H.request(H.app).post(`${API}/order/create-order`).set("Cookie", cookies).set("Origin", "https://evil.example").send({});
    expectStatus(evil, 403);
    const ours = await H.request(H.app).post(`${API}/order/create-order`).set("Cookie", cookies).set("Origin", H.ORIGIN).send({});
    assert.notStrictEqual(ours.status, 403, "same call from our own origin is not blocked");
    const noOrigin = await H.request(H.app).put(`${API}/order/order-cancel/64b7f0c2a1b2c3d4e5f60718`).set("Cookie", cookies);
    assert.notStrictEqual(noOrigin.status, 403, "non-browser clients (no Origin) are not CSRF vectors");
  });
  guard("NoSQL injection and type confusion are shut", async () => {
    const a = H.agent();
    expectStatus(await a.post(`${API}/user/login-user`).send({ email: { $gt: "" }, password: { $gt: "" } }), 400);
    expectStatus(await a.get(`${API}/product/get-all-products?category[$ne]=x`), 400);
    expectStatus(await a.get(`${API}/shop/get-shop-info/{"$ne":1}`), 400, "garbage id is a clean 400");
    expectStatus(await buyer.agent.post(`${API}/order/create-order`).send({ cart: [{ _id: { $ne: null }, qty: 1 }], shippingAddress: address, paymentMethod: "Cash On Delivery" }), 400);
  });
  guard("error responses never leak stack traces or secrets", async () => {
    const r = await buyer.agent.get(`${API}/order/get-all-orders/not-an-id`);
    const t = JSON.stringify(r.body);
    assert.ok(!t.includes("node_modules") && !t.includes("at "), "no stack");
    assert.ok(!t.includes(process.env.JWT_SECRET_KEY));
  });
  guard("forged JWT (right secret, wrong type claim) and tampered cookie are refused", async () => {
    const { sign } = require("../utils/jwt");
    const ag = H.request(H.app);
    expectStatus(await ag.get(`${API}/user/getuser`).set("Cookie", [`token=${sign(sellerA.id, "seller")}`]), 401);
    expectStatus(await ag.get(`${API}/shop/getSeller`).set("Cookie", [`seller_token=${sign(buyer.id, "user")}`]), 401);
    expectStatus(await ag.get(`${API}/user/getuser`).set("Cookie", [`token=${sign(buyer.id, "user").slice(0, -3)}abc`]), 401);
  });
  guard("sensitive collections never contain plaintext passwords", async () => {
    const raw = await H.mongoose.connection.db.collection("users").find({}).toArray();
    assert.ok(raw.length > 3);
    for (const u of raw) assert.match(u.password, /^\$2[aby]\$10\$/, "bcrypt hash");
    const shops = await H.mongoose.connection.db.collection("shops").find({}).toArray();
    for (const s of shops) assert.match(s.password, /^\$2[aby]\$10\$/);
    assert.strictEqual(await Pending.countDocuments({ "data.password": { $exists: true } }), 0);
  });
  guard("security headers on API responses", async () => {
    const r = await H.agent().get("/health");
    assert.ok(r.headers["x-content-type-options"] === "nosniff"); assert.ok(!r.headers["x-powered-by"]);
  });
});

// ------------------------------------------------------------------------------------
describe("16. Vercel serverless entry", () => {
  guard("api/index.js serves Express through the serverless handler (health, auth, 404 JSON) and reuses the DB connection", async () => {
    const handler = require("../api/index");
    const get = (path) => H.request(handler).get(path).set("Origin", H.ORIGIN);
    const h = await get("/health"); expectStatus(h, 200);
    expectStatus(await get(`${API}/user/getuser`), 401);
    const products = await get(`${API}/product/get-all-products`); expectStatus(products, 200);
    assert.ok(products.body.products.length > 0, "reads real data through the handler");
    assert.strictEqual(H.mongoose.connection.readyState, 1);
    await Promise.all([get("/health"), get("/health"), get("/health")]); // warm invocations
  });
});
