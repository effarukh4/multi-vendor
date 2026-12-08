const express = require("express");
const router = express.Router();
const catchAsyncErrors = require("../middleware/catchAsyncErrors");
const ErrorHandler = require("../utils/ErrorHandler");
const { isAuthenticated, isAdmin } = require("../middleware/auth");
const Payment = require("../model/payment");
const { buildCheckout } = require("../services/pricing");
const { stripe, paypal, currency } = require("../services/gateways");
const { round2 } = require("../services/pricing");
const { refundUnusedPayment } = require("../services/payments");

// Publishable key for the browser (safe to expose)
router.get("/stripeapikey", (req, res) => {
  res.status(200).json({ stripeApikey: process.env.STRIPE_API_KEY });
});

router.get("/paypalclientid", (req, res) => {
  res.status(200).json({ clientId: process.env.PAYPAL_CLIENT_ID || "", currency: currency().toUpperCase() });
});

// ---- Stripe: create a PaymentIntent. Amount is computed on the server. ----
router.post(
  "/process",
  isAuthenticated,
  catchAsyncErrors(async (req, res, next) => {
    const { cart, couponCode } = req.body;
    const checkout = await buildCheckout(cart, couponCode);

    const intent = await stripe().paymentIntents.create({
      amount: Math.round(checkout.totalPrice * 100),
      currency: currency(),
      automatic_payment_methods: { enabled: true, allow_redirects: "never" },
      metadata: { userId: String(req.user._id) },
    });

    await Payment.create({
      user: String(req.user._id),
      provider: "stripe",
      providerId: intent.id,
      amount: checkout.totalPrice,
      currency: currency(),
      status: "Pending",
    });

    res.status(200).json({
      success: true,
      client_secret: intent.client_secret,
      paymentIntentId: intent.id,
      amount: checkout.totalPrice,
    });
  })
);

// ---- Stripe webhook (raw body, signature verified) ----
router.post(
  "/stripe/webhook",
  catchAsyncErrors(async (req, res, next) => {
    let event;
    try {
      event = stripe().webhooks.constructEvent(
        req.body,
        req.headers["stripe-signature"],
        process.env.STRIPE_WEBHOOK_SECRET
      );
    } catch (err) {
      return next(new ErrorHandler(`Webhook signature verification failed`, 400));
    }

    const obj = event.data.object;
    if (event.type === "payment_intent.succeeded") {
      await Payment.updateOne({ providerId: obj.id, status: { $in: ["Pending", "Processing"] } }, { status: "Paid", lastEvent: event.type });
    } else if (event.type === "payment_intent.processing") {
      await Payment.updateOne({ providerId: obj.id, status: "Pending" }, { status: "Processing", lastEvent: event.type });
    } else if (event.type === "payment_intent.payment_failed") {
      await Payment.updateOne({ providerId: obj.id, status: { $ne: "Paid" } }, { status: "Failed", lastEvent: event.type });
    } else if (event.type === "charge.refunded") {
      const p = await Payment.findOne({ providerId: obj.payment_intent });
      if (p) {
        p.refundedAmount = round2(obj.amount_refunded / 100);
        p.status = p.refundedAmount >= p.amount ? "Refunded" : "Partially Refunded";
        p.lastEvent = event.type;
        await p.save();
      }
    }
    res.status(200).json({ received: true }); // idempotent: handlers above are safe to repeat
  })
);

// ---- PayPal: create (server decides amount) ----
router.post(
  "/paypal/create",
  isAuthenticated,
  catchAsyncErrors(async (req, res, next) => {
    const { cart, couponCode } = req.body;
    const checkout = await buildCheckout(cart, couponCode);
    const order = await paypal.createOrder(checkout.totalPrice);

    await Payment.create({
      user: String(req.user._id),
      provider: "paypal",
      providerId: order.id,
      amount: checkout.totalPrice,
      currency: currency(),
      status: "Pending",
    });
    res.status(200).json({ success: true, paypalOrderId: order.id, amount: checkout.totalPrice });
  })
);

// ---- PayPal: capture + verify amount/status on the server ----
router.post(
  "/paypal/capture",
  isAuthenticated,
  catchAsyncErrors(async (req, res, next) => {
    const payment = await Payment.findOne({
      provider: "paypal",
      providerId: String(req.body.paypalOrderId),
      user: String(req.user._id),
    });
    if (!payment) return next(new ErrorHandler("Payment not found", 404));
    if (payment.status === "Paid") return res.status(200).json({ success: true, alreadyCaptured: true });

    const captured = await paypal.captureOrder(payment.providerId);
    const capture = captured.purchase_units?.[0]?.payments?.captures?.[0];

    if (
      captured.status !== "COMPLETED" ||
      !capture ||
      capture.status !== "COMPLETED" ||
      round2(Number(capture.amount.value)) !== round2(payment.amount) ||
      capture.amount.currency_code.toLowerCase() !== payment.currency
    ) {
      payment.status = "Failed";
      await payment.save();
      return next(new ErrorHandler("PayPal payment could not be verified", 402));
    }

    payment.status = "Paid";
    payment.captureId = capture.id;
    await payment.save();
    res.status(200).json({ success: true });
  })
);

// ---- Admin: payment monitoring ----
router.get(
  "/admin-all-payments",
  isAuthenticated,
  isAdmin("Admin"),
  catchAsyncErrors(async (req, res) => {
    const payments = await Payment.find().sort({ createdAt: -1 }).limit(500);
    res.status(200).json({ success: true, payments });
  })
);

// ---- Admin: refund a payment that was captured but never turned into an order ----
router.post(
  "/admin-refund/:id",
  isAuthenticated,
  isAdmin("Admin"),
  catchAsyncErrors(async (req, res, next) => {
    const payment = await Payment.findById(req.params.id);
    if (!payment) return next(new ErrorHandler("Payment not found", 404));
    if (payment.consumed) return next(new ErrorHandler("This payment already belongs to an order - refund it through the order", 400));
    const ok = await refundUnusedPayment(payment.provider, payment.providerId, payment.user);
    if (!ok) return next(new ErrorHandler("Nothing to refund: the payment was never completed or is already refunded", 400));
    res.status(200).json({ success: true, payment: await Payment.findById(payment._id) });
  })
);

// ---- Buyer: own payment details ----
router.get(
  "/:id",
  isAuthenticated,
  catchAsyncErrors(async (req, res, next) => {
    const payment = await Payment.findById(req.params.id);
    if (!payment || (payment.user !== String(req.user._id) && req.user.role !== "Admin")) {
      return next(new ErrorHandler("Payment not found", 404));
    }
    res.status(200).json({ success: true, payment });
  })
);

module.exports = router;
