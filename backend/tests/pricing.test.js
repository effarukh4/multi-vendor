process.env.SHIPPING_RATE = "0.1";
const { test } = require("node:test");
const assert = require("node:assert");
const Product = require("../model/product");
const Coupon = require("../model/coupounCode");
const { buildCheckout } = require("../services/pricing");

const oid = (n) => n.toString(16).padStart(24, "0");
const mk = (n, price, stock, shopId) => ({ _id: oid(n), name: `P${n}`, discountPrice: price, originalPrice: price, stock, shopId, images: [], shop: {} });

function stub(products, coupon = null) {
  Product.find = async ({ _id }) => products.filter((p) => _id.$in.includes(p._id));
  Coupon.findOne = async () => coupon;
}

test("ignores any price/total the browser sends", async () => {
  stub([mk(1, 100, 5, "A")]);
  const r = await buildCheckout([{ _id: oid(1), qty: 2, discountPrice: 0.01, totalPrice: 1 }]);
  assert.strictEqual(r.totalPrice, 220); // 200 + 10% shipping
});

test("splits one checkout into one group per seller, totals add up", async () => {
  stub([mk(1, 33.33, 9, "A"), mk(2, 10.01, 9, "B"), mk(3, 7.77, 9, "C")]);
  const r = await buildCheckout([{ _id: oid(1), qty: 1 }, { _id: oid(2), qty: 3 }, { _id: oid(3), qty: 2 }]);
  assert.strictEqual(r.groups.length, 3);
  const sum = Math.round(r.groups.reduce((a, g) => a + g.totalPrice, 0) * 100) / 100;
  assert.strictEqual(sum, r.totalPrice);
});

test("coupon only discounts the coupon's shop", async () => {
  stub([mk(1, 100, 5, "A"), mk(2, 100, 5, "B")], { name: "SAVE10", value: 10, shopId: "A" });
  const r = await buildCheckout([{ _id: oid(1), qty: 1 }, { _id: oid(2), qty: 1 }], "SAVE10");
  assert.strictEqual(r.groups.find((g) => g.shopId === "A").discountPrice, 10);
  assert.strictEqual(r.groups.find((g) => g.shopId === "B").discountPrice, 0);
  assert.strictEqual(r.totalPrice, 220 - 10);
});

test("rejects insufficient stock (409)", async () => {
  stub([mk(1, 10, 1, "A")]);
  await assert.rejects(() => buildCheckout([{ _id: oid(1), qty: 2 }]), (e) => e.statusCode === 409);
});

test("rejects bad quantities and ids (400)", async () => {
  stub([mk(1, 10, 5, "A")]);
  for (const bad of [{ _id: oid(1), qty: 0 }, { _id: oid(1), qty: -1 }, { _id: oid(1), qty: 1.5 }, { _id: "nope", qty: 1 }]) {
    await assert.rejects(() => buildCheckout([bad]), (e) => e.statusCode === 400);
  }
});

test("rejects unknown coupon and empty cart", async () => {
  stub([mk(1, 10, 5, "A")], null);
  await assert.rejects(() => buildCheckout([{ _id: oid(1), qty: 1 }], "NOPE"), (e) => e.statusCode === 400);
  await assert.rejects(() => buildCheckout([]), (e) => e.statusCode === 400);
});

test("duplicate cart lines for one product are merged", async () => {
  stub([mk(1, 10, 3, "A")]);
  await assert.rejects(() => buildCheckout([{ _id: oid(1), qty: 2 }, { _id: oid(1), qty: 2 }]), (e) => e.statusCode === 409);
});
