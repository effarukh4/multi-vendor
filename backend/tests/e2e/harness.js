// End-to-end harness: REAL Express app + REAL MongoDB. Only third-party SaaS is replaced:
//   Cloudinary (uploads), SMTP (mail), Stripe/PayPal REST calls. Stripe's real webhook
//   signature code is used so signature handling is tested for real.
const path = require("path");
process.env.NODE_ENV = "DEVELOPMENT"; // lax, non-secure cookies so supertest agents keep them
process.env.JWT_SECRET_KEY = "e2e-" + "x".repeat(40);
process.env.ACTIVATION_SECRET = "e2e-" + "y".repeat(40);
process.env.JWT_EXPIRES = "1h";
process.env.CLIENT_URLS = "http://localhost:3000";
process.env.FRONTEND_URL = "http://localhost:3000";
process.env.STRIPE_API_KEY = "pk_test_e2e";
process.env.STRIPE_SECRET_KEY = "sk_test_e2e";
process.env.STRIPE_WEBHOOK_SECRET = "whsec_e2e_secret";
process.env.PAYPAL_CLIENT_ID = "paypal-client";
process.env.PAYPAL_CLIENT_SECRET = "paypal-secret";
process.env.CURRENCY = "usd";
process.env.RATE_LIMIT_DISABLED = "true";
process.env.SHIPPING_RATE = "0.1";
process.env.LOW_STOCK_THRESHOLD = "5";
const DB_URL = process.env.TEST_DB_URL || "mongodb://127.0.0.1:27117";
const DB_NAME = `marketplace_e2e_${process.pid}`; // throw-away DB, dropped afterwards
process.env.DB_URL = DB_URL;

const mongoose = require("mongoose");
const nodemailer = require("nodemailer");
const cloudinary = require("cloudinary");
const RealStripe = require("stripe");

// ---------------- fakes ----------------
const mails = [];
nodemailer.createTransport = () => ({ sendMail: async (o) => { mails.push(o); } });

const uploads = { up: [], destroyed: [] };
let uploadSeq = 0;
cloudinary.v2.uploader.upload = async (data, opts = {}) => {
  uploads.up.push({ folder: opts.folder });
  uploadSeq++;
  return { public_id: `${opts.folder || "x"}/img${uploadSeq}`, secure_url: `https://cdn.test/${opts.folder || "x"}/img${uploadSeq}.png`, url: `http://cdn.test/img${uploadSeq}.png` };
};
cloudinary.v2.uploader.destroy = async (id) => { uploads.destroyed.push(id); return { result: "ok" }; };

const gw = { intents: {}, stripeRefunds: [], paypalOrders: {}, paypalRefunds: [], seq: 0 };
const realWebhooks = new RealStripe("sk_test_e2e").webhooks;
const fakeGateways = {
  currency: () => "usd",
  stripe: () => ({
    paymentIntents: {
      create: async ({ amount, currency, metadata }) => {
        const id = `pi_test_${++gw.seq}`;
        gw.intents[id] = { id, amount, currency, metadata, status: "requires_payment_method", amount_received: 0, client_secret: `${id}_secret` };
        return gw.intents[id];
      },
      retrieve: async (id) => gw.intents[id],
    },
    refunds: { create: async (r) => { gw.stripeRefunds.push(r); return { id: "re_" + gw.seq, ...r }; } },
    webhooks: realWebhooks,
  }),
  paypal: {
    createOrder: async (amount) => { const id = `PP-${++gw.seq}`; gw.paypalOrders[id] = { id, amount, approved: false }; return { id }; },
    captureOrder: async (id) => {
      const o = gw.paypalOrders[id];
      if (!o || !o.approved) return { status: "PAYER_ACTION_REQUIRED" };
      return { status: "COMPLETED", purchase_units: [{ payments: { captures: [{ id: "CAP-" + id, status: "COMPLETED", amount: { value: (o.captureAmount ?? o.amount).toFixed(2), currency_code: "USD" } }] } }] };
    },
    refundCapture: async (captureId, amount) => { gw.paypalRefunds.push({ captureId, amount }); return { id: "RF" }; },
  },
};
const gwPath = require.resolve(path.join(__dirname, "../../services/gateways"));
require.cache[gwPath] = { id: gwPath, filename: gwPath, loaded: true, exports: fakeGateways };

// helpers that simulate what the customer does at the provider
gw.webhooks = realWebhooks;
gw.payStripe = (id, { amount } = {}) => { const i = gw.intents[id]; i.status = "succeeded"; i.amount_received = amount ?? i.amount; };
gw.failStripe = (id) => { gw.intents[id].status = "requires_payment_method"; };
gw.approvePaypal = (id, captureAmount) => { gw.paypalOrders[id].approved = true; if (captureAmount !== undefined) gw.paypalOrders[id].captureAmount = captureAmount; };

// ---------------- app + db ----------------
const request = require("supertest");
const app = require("../../app");
const User = require("../../model/user");
const Shop = require("../../model/shop");

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const ORIGIN = "http://localhost:3000";

async function connect() {
  await mongoose.connect(DB_URL, { dbName: DB_NAME, serverSelectionTimeoutMS: 3000 });
  await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
}
async function disconnect() {
  await mongoose.connection.dropDatabase().catch(() => {});
  await mongoose.disconnect();
}
const dbAvailable = async () => {
  try { await mongoose.connect(DB_URL, { dbName: DB_NAME, serverSelectionTimeoutMS: 2500 }); await mongoose.disconnect(); return true; } catch { return false; }
};

// supertest agent that always sends the allowed Origin (like the real SPA does)
const agent = () => {
  const a = request.agent(app);
  for (const m of ["post", "put", "delete", "get"]) {
    const orig = a[m].bind(a);
    a[m] = (...args) => orig(...args).set("Origin", ORIGIN);
  }
  return a;
};

let n = 0;
const uniq = (p) => `${p}${Date.now().toString(36)}${++n}`;

async function registerBuyer(name = "Buyer") {
  const email = `${uniq("buyer")}@test.com`;
  const a = agent();
  const mailsBefore = mails.length;
  let r = await a.post("/api/v2/user/create-user").send({ name, email, password: "Passw0rd!x", avatar: PNG });
  if (r.status !== 201) throw new Error("create-user failed: " + JSON.stringify(r.body));
  const token = /activation\/([a-f0-9]{64})/.exec(mails[mails.length - 1].text)[1];
  r = await a.post("/api/v2/user/activation").send({ activation_token: token });
  if (r.status !== 201) throw new Error("activation failed: " + JSON.stringify(r.body));
  return { agent: a, email, password: "Passw0rd!x", user: r.body.user, id: String(r.body.user._id) };
}
async function registerSeller(name = "Shop") {
  const email = `${uniq("seller")}@test.com`;
  const a = agent();
  let r = await a.post("/api/v2/shop/create-shop").send({ name, email, password: "Passw0rd!x", avatar: PNG, address: "1 Market St", phoneNumber: 5551234567, zipCode: 12345 });
  if (r.status !== 201) throw new Error("create-shop failed: " + JSON.stringify(r.body));
  const token = /seller\/activation\/([a-f0-9]{64})/.exec(mails[mails.length - 1].text)[1];
  r = await a.post("/api/v2/shop/activation").send({ activation_token: token });
  if (r.status !== 201) throw new Error("shop activation failed: " + JSON.stringify(r.body));
  return { agent: a, email, password: "Passw0rd!x", shop: r.body.seller, id: String(r.body.seller._id) };
}
async function makeAdmin() {
  const email = `${uniq("admin")}@test.com`;
  const u = new User({ name: "Admin", email, password: "Adm1nPass!x", role: "Admin", avatar: { public_id: "a", url: "u" } });
  await u.save();
  const a = agent();
  const r = await a.post("/api/v2/user/login-user").send({ email, password: "Adm1nPass!x" });
  if (r.status !== 200) throw new Error("admin login failed " + JSON.stringify(r.body));
  return { agent: a, id: String(u._id) };
}
async function addProduct(seller, over = {}) {
  const r = await seller.agent.post("/api/v2/product/create-product").send({
    name: "Widget " + uniq("w"), description: "A very fine widget", category: "Others", tags: "widget",
    originalPrice: 120, discountPrice: 100, stock: 10, images: [PNG], ...over,
  });
  if (r.status !== 201) throw new Error("create-product failed: " + JSON.stringify(r.body));
  return r.body.product;
}
const address = { address1: "5 Test Road", address2: "", city: "Lahore", country: "PK", zipCode: 54000, addressType: "Home" };

module.exports = { app, request, agent, mails, uploads, gw, PNG, ORIGIN, address, connect, disconnect, dbAvailable,
  registerBuyer, registerSeller, makeAdmin, addProduct, User, Shop, mongoose };
