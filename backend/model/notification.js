const mongoose = require("mongoose");

const notificationSchema = new mongoose.Schema(
  {
    recipient: { type: String, required: true, index: true }, // user id or shop id
    recipientType: { type: String, enum: ["user", "seller"], required: true },
    type: { type: String, required: true }, // order_placed, new_order, order_status, low_stock, refund ...
    message: { type: String, required: true },
    relatedId: { type: String },
    read: { type: Boolean, default: false },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Notification", notificationSchema);
