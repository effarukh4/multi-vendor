const mongoose = require("mongoose");

const paymentSchema = new mongoose.Schema(
  {
    user: { type: String, required: true, index: true },
    provider: { type: String, enum: ["stripe", "paypal"], required: true },
    providerId: { type: String, required: true, unique: true }, // PaymentIntent id / PayPal order id
    captureId: { type: String }, // PayPal capture id (needed for refunds)
    amount: { type: Number, required: true }, // major units, e.g. 25.50
    currency: { type: String, required: true },
    status: {
      type: String,
      enum: ["Pending", "Processing", "Paid", "Failed", "Refunded", "Partially Refunded"],
      default: "Pending",
    },
    consumed: { type: Boolean, default: false }, // a payment can pay for ONE checkout only
    orderIds: [{ type: String }],
    refundedAmount: { type: Number, default: 0 },
    lastEvent: { type: String },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Payment", paymentSchema);
