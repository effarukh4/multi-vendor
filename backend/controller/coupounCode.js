const express = require("express");
const catchAsyncErrors = require("../middleware/catchAsyncErrors");
const ErrorHandler = require("../utils/ErrorHandler");
const { isSeller } = require("../middleware/auth");
const CoupounCode = require("../model/coupounCode");
const Product = require("../model/product");
const v = require("../utils/validate");
const router = express.Router();

// create coupon: the coupon ALWAYS belongs to the logged-in seller's shop.
// (Tutorial bug: shopId came from the body, so a seller could mint a 100% coupon on
//  someone else's shop and make that shop sell for free.)
router.post(
  "/create-coupon-code",
  isSeller,
  catchAsyncErrors(async (req, res, next) => {
    const name = v.text(req.body.name, "Coupon name", { min: 3, max: 30 });
    const value = Number(req.body.value);
    if (!Number.isFinite(value) || value <= 0 || value > 90) {
      return next(new ErrorHandler("Discount must be between 1 and 90 percent", 400));
    }
    if (await CoupounCode.findOne({ name })) return next(new ErrorHandler("Coupoun code already exists!", 400));

    const data = { name, value, shopId: String(req.seller._id) };
    if (req.body.minAmount !== undefined && req.body.minAmount !== "" && req.body.minAmount !== null) data.minAmount = Number(req.body.minAmount);
    if (req.body.maxAmount !== undefined && req.body.maxAmount !== "" && req.body.maxAmount !== null) data.maxAmount = Number(req.body.maxAmount);
    if (req.body.selectedProduct) {
      const own = await Product.findOne({ _id: String(req.body.selectedProduct), shopId: data.shopId });
      if (!own) return next(new ErrorHandler("Selected product is not in your shop", 400));
      data.selectedProduct = String(own._id);
    }

    const coupounCode = await CoupounCode.create(data);
    res.status(201).json({ success: true, coupounCode });
  })
);

router.get(
  "/get-coupon/:id",
  isSeller,
  catchAsyncErrors(async (req, res) => {
    const couponCodes = await CoupounCode.find({ shopId: String(req.seller._id) });
    res.status(200).json({ success: true, couponCodes });
  })
);

// delete: only the owning shop (Tutorial bug: any seller could delete any coupon)
router.delete(
  "/delete-coupon/:id",
  isSeller,
  catchAsyncErrors(async (req, res, next) => {
    const couponCode = await CoupounCode.findOneAndDelete({ _id: req.params.id, shopId: String(req.seller._id) });
    if (!couponCode) return next(new ErrorHandler("Coupon code dosen't exists!", 404));
    res.status(200).json({ success: true, message: "Coupon code deleted successfully!" });
  })
);

// public lookup by name (checkout page). Returns only what checkout needs.
router.get(
  "/get-coupon-value/:name",
  catchAsyncErrors(async (req, res) => {
    const c = await CoupounCode.findOne({ name: String(req.params.name) });
    res.status(200).json({
      success: true,
      couponCode: c ? { _id: c._id, name: c.name, value: c.value, shopId: c.shopId, selectedProduct: c.selectedProduct, minAmount: c.minAmount, maxAmount: c.maxAmount } : null,
    });
  })
);

module.exports = router;
