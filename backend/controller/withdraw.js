const Shop = require("../model/shop");
const ErrorHandler = require("../utils/ErrorHandler");
const catchAsyncErrors = require("../middleware/catchAsyncErrors");
const express = require("express");
const { isSeller, isAuthenticated, isAdmin } = require("../middleware/auth");
const Withdraw = require("../model/withdraw");
const sendMail = require("../utils/sendMail");
const router = express.Router();

// create withdraw request --- only for seller
router.post(
  "/create-withdraw-request",
  isSeller,
  catchAsyncErrors(async (req, res, next) => {
    const amount = Number(req.body.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      return next(new ErrorHandler("Enter a valid amount", 400));
    }

    // atomic: only succeeds while the balance still covers the amount
    const shop = await Shop.findOneAndUpdate(
      { _id: req.seller._id, availableBalance: { $gte: amount } },
      { $inc: { availableBalance: -amount } },
      { new: true }
    );
    if (!shop) return next(new ErrorHandler("Insufficient balance", 400));

    const withdraw = await Withdraw.create({
      seller: { _id: String(req.seller._id), name: req.seller.name, email: req.seller.email },
      amount,
    });

    try {
      await sendMail({
        email: req.seller.email,
        subject: "Withdraw Request",
        message: `Hello ${req.seller.name}, Your withdraw request of ${amount}$ is processing. It will take 3days to 7days to processing! `,
      });
    } catch (error) {
      console.error("withdraw email failed:", error.message); // request is still recorded
    }

    res.status(201).json({ success: true, withdraw });
  })
);

// get all withdraws --- admnin

router.get(
  "/get-all-withdraw-request",
  isAuthenticated,
  isAdmin("Admin"),
  catchAsyncErrors(async (req, res, next) => {
    try {
      const withdraws = await Withdraw.find().sort({ createdAt: -1 });

      res.status(200).json({
        success: true,
        withdraws,
      });
    } catch (error) {
      return next(new ErrorHandler(error.message, 500));
    }
  })
);

// update withdraw request ---- admin
router.put(
  "/update-withdraw-request/:id",
  isAuthenticated,
  isAdmin("Admin"),
  catchAsyncErrors(async (req, res, next) => {
    // atomic: a request can be marked paid only once (no double-processing / double e-mail)
    const withdraw = await Withdraw.findOneAndUpdate(
      { _id: req.params.id, status: "Processing" },
      { status: "succeed", updatedAt: Date.now() },
      { new: true }
    );
    if (!withdraw) return next(new ErrorHandler("Withdraw request not found or already processed", 400));

    // seller comes from the stored request, NOT from the request body
    const seller = await Shop.findById(withdraw.seller._id);
    if (seller) {
      seller.transections.push({ _id: withdraw._id, amount: withdraw.amount, updatedAt: withdraw.updatedAt, status: withdraw.status });
      await seller.save();
      try {
        await sendMail({
          email: seller.email,
          subject: "Payment confirmation",
          message: `Hello ${seller.name}, Your withdraw request of ${withdraw.amount}$ is on the way. Delivery time depends on your bank's rules it usually takes 3days to 7days.`,
        });
      } catch (error) {
        console.error("withdraw confirmation email failed:", error.message);
      }
    }
    res.status(200).json({ success: true, withdraw });
  })
);

module.exports = router;
