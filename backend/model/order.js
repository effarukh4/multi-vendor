const mongoose = require("mongoose");

// One Order document = the part of a checkout that belongs to ONE seller.
// Orders from the same checkout share `checkoutId` (the "parent order").
const orderSchema = new mongoose.Schema({
  checkoutId: { type: String, index: true },
  shopId: { type: String, index: true },
  cart: { type: Array, required: true },
  shippingAddress: { type: Object, required: true },
  user: { type: Object, required: true },

  itemsPrice: { type: Number, default: 0 },
  shippingPrice: { type: Number, default: 0 },
  discountPrice: { type: Number, default: 0 },
  couponCode: { type: String },
  totalPrice: { type: Number, required: true }, // amount for THIS seller's part

  status: { type: String, default: "Processing" },
  paymentInfo: {
    id: { type: String },
    status: { type: String },
    type: { type: String },
  },
  paymentId: { type: String }, // Payment document id
  sellerCredited: { type: Boolean, default: false },
  refundedAmount: { type: Number, default: 0 },

  paidAt: { type: Date },
  deliveredAt: { type: Date },
  cancelledAt: { type: Date },
  createdAt: { type: Date, default: Date.now },
});

module.exports = mongoose.model("Order", orderSchema);
