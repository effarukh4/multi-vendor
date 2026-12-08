const express = require("express");
const router = express.Router();
const catchAsyncErrors = require("../middleware/catchAsyncErrors");
const { isUserOrSeller } = require("../middleware/auth");
const Notification = require("../model/notification");

router.get("/my", isUserOrSeller, catchAsyncErrors(async (req, res) => {
  const notifications = await Notification.find({ recipient: req.actor.id, recipientType: req.actor.type }).sort({ createdAt: -1 }).limit(100);
  const unread = notifications.filter((n) => !n.read).length;
  res.status(200).json({ success: true, unread, notifications });
}));

router.put("/read-all", isUserOrSeller, catchAsyncErrors(async (req, res) => {
  await Notification.updateMany({ recipient: req.actor.id, recipientType: req.actor.type, read: false }, { read: true });
  res.status(200).json({ success: true });
}));

router.put("/:id/read", isUserOrSeller, catchAsyncErrors(async (req, res) => {
  await Notification.updateOne({ _id: req.params.id, recipient: req.actor.id }, { read: true });
  res.status(200).json({ success: true });
}));

module.exports = router;
