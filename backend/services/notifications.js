const Notification = require("../model/notification");

// Best-effort: a failed notification must never fail an order.
async function notify(recipient, recipientType, type, message, relatedId) {
  try {
    await Notification.create({ recipient: String(recipient), recipientType, type, message, relatedId });
  } catch (e) {
    console.error("notification failed:", e.message);
  }
}

module.exports = { notify };
