const Payment = require("../model/payment");
const ErrorHandler = require("../utils/ErrorHandler");
const { stripe, paypal, currency } = require("./gateways");
const { round2 } = require("./pricing");

// Confirms with the PROVIDER (not the browser) that this payment really succeeded for
// exactly this amount and this buyer. Returns the Payment document.
async function verifyPayment({ provider, providerId, userId, expectedAmount }) {
  const payment = await Payment.findOne({ provider, providerId, user: String(userId) });
  if (!payment) throw new ErrorHandler("Payment not found for this account", 402);
  if (payment.consumed) throw new ErrorHandler("This payment has already been used for an order", 409);
  if (round2(payment.amount) !== round2(expectedAmount)) {
    throw new ErrorHandler("Cart changed since payment was created", 409);
  }

  if (provider === "stripe") {
    const intent = await stripe().paymentIntents.retrieve(providerId);
    if (intent.status !== "succeeded") throw new ErrorHandler("Payment has not succeeded", 402);
    if (intent.amount_received !== Math.round(expectedAmount * 100)) {
      throw new ErrorHandler("Paid amount does not match order total", 409);
    }
    if (intent.metadata && intent.metadata.userId !== String(userId)) {
      throw new ErrorHandler("Payment belongs to a different account", 403);
    }
  } else if (payment.status !== "Paid") {
    // PayPal is verified at capture time (see controller/payment.js)
    throw new ErrorHandler("PayPal payment has not been captured", 402);
  }

  if (payment.status !== "Paid") {
    payment.status = "Paid";
    await payment.save();
  }
  return payment;
}

// Atomically mark a payment as used; returns null if somebody else already used it.
const consumePayment = (paymentId, orderIds) =>
  Payment.findOneAndUpdate({ _id: paymentId, consumed: false }, { consumed: true, orderIds }, { new: true });

// Refund `amount` (major units) of a payment through its provider and record it.
async function refundPayment(paymentId, amount) {
  const payment = await Payment.findById(paymentId);
  if (!payment) throw new ErrorHandler("Payment record not found", 404);
  amount = round2(amount);
  if (amount <= 0 || round2(payment.refundedAmount + amount) > round2(payment.amount)) {
    throw new ErrorHandler("Invalid refund amount", 400);
  }

  if (payment.provider === "stripe") {
    await stripe().refunds.create({ payment_intent: payment.providerId, amount: Math.round(amount * 100) });
  } else {
    if (!payment.captureId) throw new ErrorHandler("PayPal capture id missing", 500);
    await paypal.refundCapture(payment.captureId, amount);
  }

  payment.refundedAmount = round2(payment.refundedAmount + amount);
  payment.status = payment.refundedAmount >= payment.amount ? "Refunded" : "Partially Refunded";
  await payment.save();
  return payment;
}

// A customer paid but no order could be created (e.g. the item sold out in between).
// Claims the payment atomically (so it can never also pay for an order) and refunds it in full.
// Returns true when money was handed back. Never throws: callers use it on failure paths.
async function refundUnusedPayment(provider, providerId, userId) {
  try {
    const payment = await Payment.findOne({ provider, providerId: String(providerId), user: String(userId), consumed: false });
    if (!payment || payment.status === "Refunded" || payment.status === "Failed") return false;

    if (provider === "stripe") {
      const intent = await stripe().paymentIntents.retrieve(providerId);
      if (intent.status !== "succeeded") return false; // nothing was charged
    } else if (payment.status !== "Paid") {
      return false; // PayPal order never captured => no money moved
    }

    const claimed = await Payment.findOneAndUpdate({ _id: payment._id, consumed: false }, { consumed: true, status: "Paid" }, { new: true });
    if (!claimed) return false;
    await refundPayment(claimed._id, claimed.amount - claimed.refundedAmount);
    return true;
  } catch (e) {
    console.error("AUTO-REFUND FAILED for", provider, providerId, e.message);
    return false;
  }
}

module.exports = { verifyPayment, consumePayment, refundPayment, refundUnusedPayment, currency };
