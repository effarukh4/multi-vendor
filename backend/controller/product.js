const express = require("express");
const { publicShop } = require("../utils/publicShop");
const v = require("../utils/validate");
const { isSeller, isAuthenticated, isAdmin } = require("../middleware/auth");
const catchAsyncErrors = require("../middleware/catchAsyncErrors");
const router = express.Router();
const Product = require("../model/product");
const Order = require("../model/order");
const Shop = require("../model/shop");
const cloudinary = require("cloudinary");
const ErrorHandler = require("../utils/ErrorHandler");

// create product (seller only; shop is taken from the session, never from the body)
router.post(
  "/create-product",
  isSeller,
  catchAsyncErrors(async (req, res, next) => {
    try {
      const shop = req.seller;
      const { name, description, category, tags, originalPrice, discountPrice, stock } = req.body;

      if (!(Number(discountPrice) >= 0) || !(Number(stock) >= 0) || (originalPrice !== undefined && originalPrice !== "" && !(Number(originalPrice) >= 0))) {
        return next(new ErrorHandler("Price and stock must be non-negative numbers", 400));
      }

      let images = [];
      if (typeof req.body.images === "string") images.push(req.body.images);
      else images = req.body.images || [];
      if (images.length === 0) return next(new ErrorHandler("Please upload at least one image", 400));

      const imagesLinks = [];
      for (let i = 0; i < images.length; i++) {
        v.imageDataUrl(images[i], "Product image");
        const result = await cloudinary.v2.uploader.upload(images[i], { folder: "products" });
        imagesLinks.push({ public_id: result.public_id, url: result.secure_url });
      }

      const product = await Product.create({
        name, description, category, tags,
        originalPrice, discountPrice, stock,
        images: imagesLinks,
        shopId: String(shop._id),
        shop: publicShop(shop), // never embed the full seller document (bank details, balance...)
      });

      res.status(201).json({ success: true, product });
    } catch (error) {
      return next(error instanceof ErrorHandler ? error : new ErrorHandler(error.message || error, 400));
    }
  })
);

// get all products of a shop
router.get(
  "/get-all-products-shop/:id",
  catchAsyncErrors(async (req, res, next) => {
    try {
      const products = await Product.find({ shopId: req.params.id });

      res.status(200).json({
        success: true,
        products,
      });
    } catch (error) {
      return next(new ErrorHandler(error, 400));
    }
  })
);

// delete product of a shop (owner only)
router.delete(
  "/delete-shop-product/:id",
  isSeller,
  catchAsyncErrors(async (req, res, next) => {
    try {
      const product = await Product.findById(req.params.id);

      if (!product) {
        return next(new ErrorHandler("Product is not found with this id", 404));
      }
      if (product.shopId !== String(req.seller._id)) {
        return next(new ErrorHandler("You can only delete your own products", 403));
      }

      for (let i = 0; i < product.images.length; i++) {
        await cloudinary.v2.uploader.destroy(product.images[i].public_id);
      }

      await product.deleteOne();

      res.status(200).json({
        success: true,
        message: "Product Deleted successfully!",
      });
    } catch (error) {
      return next(error instanceof ErrorHandler ? error : new ErrorHandler(error.message || error, 400));
    }
  })
);

// get all products
router.get(
  "/get-all-products",
  catchAsyncErrors(async (req, res, next) => {
    try {
      const products = await Product.find().sort({ createdAt: -1 }).lean();

      res.status(200).json({
        success: true,
        products,
      });
    } catch (error) {
      return next(new ErrorHandler(error, 400));
    }
  })
);

// review for a product
router.put(
  "/create-new-review",
  isAuthenticated,
  catchAsyncErrors(async (req, res, next) => {
    try {
      const { comment, productId, orderId } = req.body;
      const rating = Number(req.body.rating);

      if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
        return next(new ErrorHandler("Rating must be a whole number from 1 to 5", 400));
      }

      // only a buyer whose order containing this product was DELIVERED may review it
      const order = await Order.findOne({
        _id: orderId,
        "user._id": String(req.user._id),
        status: "Delivered",
        "cart._id": String(productId),
      });
      if (!order) {
        return next(new ErrorHandler("You can only review products you have received", 403));
      }

      const product = await Product.findById(productId);
      if (!product) return next(new ErrorHandler("Product not found", 404));

      const me = { _id: String(req.user._id), name: req.user.name, avatar: req.user.avatar };
      const existing = product.reviews.find((rev) => String(rev.user._id) === String(req.user._id));

      if (existing) {
        existing.rating = rating;
        existing.comment = comment;
        existing.user = me;
      } else {
        product.reviews.push({ user: me, rating, comment, productId });
      }

      product.ratings = product.reviews.reduce((a, r) => a + r.rating, 0) / product.reviews.length;
      await product.save({ validateBeforeSave: false });

      await Order.findByIdAndUpdate(
        orderId,
        { $set: { "cart.$[elem].isReviewed": true } },
        { arrayFilters: [{ "elem._id": String(productId) }], new: true }
      );

      res.status(200).json({ success: true, message: "Reviwed succesfully!" });
    } catch (error) {
      return next(error instanceof ErrorHandler ? error : new ErrorHandler(error.message || error, 400));
    }
  })
);

// all products --- for admin
router.get(
  "/admin-all-products",
  isAuthenticated,
  isAdmin("Admin"),
  catchAsyncErrors(async (req, res, next) => {
    try {
      const products = await Product.find().sort({
        createdAt: -1,
      });
      res.status(200).json({
        success: true,
        products,
      });
    } catch (error) {
      return next(error instanceof ErrorHandler ? error : new ErrorHandler(error.message || error, 500));
    }
  })
);
module.exports = router;
