const ErrorHandler = require("../utils/ErrorHandler");

const currency = () => (process.env.CURRENCY || "usd").toLowerCase();

let _stripe;
const stripe = () => {
  if (!process.env.STRIPE_SECRET_KEY) throw new ErrorHandler("Stripe is not configured", 503);
  if (!_stripe) _stripe = require("stripe")(process.env.STRIPE_SECRET_KEY);
  return _stripe;
};

// ---------- PayPal (REST v2 via fetch, Node >= 18) ----------
const paypalBase = () =>
  process.env.PAYPAL_MODE === "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com";

async function paypalToken() {
  if (!process.env.PAYPAL_CLIENT_ID || !process.env.PAYPAL_CLIENT_SECRET) {
    throw new ErrorHandler("PayPal is not configured", 503);
  }
  const auth = Buffer.from(`${process.env.PAYPAL_CLIENT_ID}:${process.env.PAYPAL_CLIENT_SECRET}`).toString("base64");
  const res = await fetch(`${paypalBase()}/v1/oauth2/token`, {
    method: "POST",
    headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=client_credentials",
  });
  const data = await res.json();
  if (!res.ok) throw new ErrorHandler("PayPal authentication failed", 502);
  return data.access_token;
}

async function paypalRequest(path, body, extraHeaders = {}) {
  const token = await paypalToken();
  const res = await fetch(`${paypalBase()}${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...extraHeaders },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ErrorHandler(data.message || "PayPal request failed", 502);
  return data;
}

const paypal = {
  createOrder: (amount) =>
    paypalRequest("/v2/checkout/orders", {
      intent: "CAPTURE",
      purchase_units: [{ amount: { currency_code: currency().toUpperCase(), value: amount.toFixed(2) } }],
      application_context: { shipping_preference: "NO_SHIPPING" },
    }),
  captureOrder: (id) => paypalRequest(`/v2/checkout/orders/${id}/capture`, null, { Prefer: "return=representation" }),
  refundCapture: (captureId, amount) =>
    paypalRequest(`/v2/payments/captures/${captureId}/refund`, {
      amount: { value: amount.toFixed(2), currency_code: currency().toUpperCase() },
    }),
};

module.exports = { stripe, paypal, currency };
