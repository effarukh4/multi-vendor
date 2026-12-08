const express = require("express");
const crypto = require("crypto");
const router = express.Router();
const ErrorHandler = require("../utils/ErrorHandler");
const catchAsyncErrors = require("../middleware/catchAsyncErrors");
const { isAuthenticated, isSeller, isAdmin } = require("../middleware/auth");
const Order = require("../model/order");
const Shop = require("../model/shop");
const Product = require("../model/product");
const { buildCheckout, round2 } = require("../services/pricing");
const { reserveStock, releaseStock } = require("../services/inventory");
const { verifyPayment, consumePayment, refundPayment, refundUnusedPayment } = require("../services/payments");
const { notify } = require("../services/notifications");

const SELLER_FLOW = ["Processing", "Transferred to delivery partner", "Shipping", "Received", "On the way", "Delivered"];
const COMMISSION = 0.1; // platform keeps 10% of a delivered order
const LOW_STOCK = Number(process.env.LOW_STOCK_THRESHOLD || 5);
const ONLINE = { Stripe: { provider: "stripe", label: "Credit Card" }, Paypal: { provider: "paypal", label: "Paypal" } };

const isOnline = (order) => order.paymentInfo && ["Credit Card", "Paypal"].includes(order.paymentInfo.type) && order.paymentId;

// ---------------- create order(s) from a checkout ----------------
router.post(
  "/create-order",
  isAuthenticated,
  catchAsyncErrors(async (req, res, next) => {
    const { cart, shippingAddress, couponCode, paymentMethod, paymentRef } = req.body;

    if (!shippingAddress || !shippingAddress.address1 || !shippingAddress.city || !shippingAddress.country) {
      return next(new ErrorHandler("Please provide a complete shipping address", 400));
    }
    const method = paymentMethod === "Cash On Delivery" ? "COD" : ONLINE[paymentMethod];
    if (!method) return next(new ErrorHandler("Unsupported payment method", 400));
    if (method === "COD" && process.env.ALLOW_COD === "false") {
      return next(new ErrorHandler("Cash on delivery is disabled", 400));
    }

    // 1. prices / stock from the DB, never from the browser
    let checkout;
    try {
      checkout = await buildCheckout(cart, couponCode);
    } catch (err) {
      // 409 = something sold out / disappeared. If the buyer ALREADY paid, hand the money back
      // instead of leaving them charged without an order.
      if (method !== "COD" && err instanceof ErrorHandler && err.statusCode === 409 && paymentRef) {
        const refunded = await refundUnusedPayment(method.provider, String(paymentRef), req.user._id);
        if (refunded) err.message += " Your payment has been refunded.";
      }
      return next(err);
    }

    // 2. online payments must be verified with the provider
    let payment = null;
    if (method !== "COD") {
      payment = await verifyPayment({
        provider: method.provider,
        providerId: String(paymentRef),
        userId: req.user._id,
        expectedAmount: checkout.totalPrice,
      });
    }

    const allItems = checkout.groups.flatMap((g) => g.items);
    const refundOnFailure = async () => {
      if (payment) {
        try { await refundPayment(payment._id, payment.amount); } catch (e) { console.error("AUTO-REFUND FAILED for payment", String(payment._id), e.message); }
      }
    };

    // 3. atomic stock reservation (no overselling)
    const reserved = await reserveStock(allItems);
    if (!reserved) {
      await refundOnFailure();
      return next(new ErrorHandler("Some items just sold out. Any payment taken has been refunded.", 409));
    }

    // 4. build one order per seller sharing a checkoutId
    const checkoutId = crypto.randomUUID();
    const buyer = {
      _id: String(req.user._id),
      name: req.user.name,
      email: req.user.email,
      phoneNumber: req.user.phoneNumber,
      avatar: req.user.avatar,
    };
    const orders = [];
    try {
      for (const g of checkout.groups) {
        const paidNow = method !== "COD";
        orders.push(
          await Order.create({
            checkoutId,
            shopId: g.shopId,
            cart: g.items,
            shippingAddress,
            user: buyer,
            itemsPrice: g.itemsPrice,
            shippingPrice: g.shippingPrice,
            discountPrice: g.discountPrice,
            couponCode: checkout.couponCode,
            totalPrice: g.totalPrice,
            paymentId: payment ? String(payment._id) : undefined,
            paymentInfo: paidNow
              ? { id: String(paymentRef), status: "succeeded", type: method.label }
              : { type: "Cash On Delivery" },
            paidAt: paidNow ? new Date() : undefined,
          })
        );
      }
      if (payment) {
        const consumed = await consumePayment(payment._id, orders.map((o) => String(o._id)));
        if (!consumed) throw new ErrorHandler("This payment has already been used", 409);
      }
    } catch (err) {
      await Order.deleteMany({ _id: { $in: orders.map((o) => o._id) } });
      await releaseStock(allItems);
      if (!(err instanceof ErrorHandler && err.statusCode === 409)) await refundOnFailure();
      return next(err instanceof ErrorHandler ? err : new ErrorHandler("Could not place order", 500));
    }

    // 5. notifications (best effort)
    await notify(req.user._id, "user", "order_placed", `Your order has been placed (${orders.length} seller order${orders.length > 1 ? "s" : ""}).`, checkoutId);
    for (const o of orders) {
      await notify(o.shopId, "seller", "new_order", `New order for $${o.totalPrice}`, String(o._id));
    }
    const low = await Product.find({ _id: { $in: allItems.map((i) => i._id) }, stock: { $lte: LOW_STOCK } });
    for (const p of low) await notify(p.shopId, "seller", "low_stock", `"${p.name}" is low on stock (${p.stock} left)`, String(p._id));

    res.status(201).json({ success: true, checkoutId, orders });
  })
);

// ---------------- buyer's orders ----------------
router.get(
  "/get-all-orders/:userId",
  isAuthenticated,
  catchAsyncErrors(async (req, res, next) => {
    if (req.params.userId !== String(req.user._id) && req.user.role !== "Admin") {
      return next(new ErrorHandler("Not allowed", 403));
    }
    const orders = await Order.find({ "user._id": req.params.userId }).sort({ createdAt: -1 });
    res.status(200).json({ success: true, orders });
  })
);

// ---------------- seller's orders (only their own) ----------------
router.get(
  "/get-seller-all-orders/:shopId",
  isSeller,
  catchAsyncErrors(async (req, res, next) => {
    if (req.params.shopId !== String(req.seller._id)) return next(new ErrorHandler("Not allowed", 403));
    const orders = await Order.find({ shopId: req.params.shopId }).sort({ createdAt: -1 });
    res.status(200).json({ success: true, orders });
  })
);

// ---------------- seller updates fulfilment status ----------------
router.put(
  "/update-order-status/:id",
  isSeller,
  catchAsyncErrors(async (req, res, next) => {
    const order = await Order.findById(req.params.id);
    if (!order) return next(new ErrorHandler("Order not found with this id", 404));
    if (order.shopId !== String(req.seller._id)) return next(new ErrorHandler("This order does not belong to your shop", 403));

    const from = SELLER_FLOW.indexOf(order.status);
    const to = SELLER_FLOW.indexOf(req.body.status);
    if (from === -1) return next(new ErrorHandler(`Order is "${order.status}" and can no longer be updated`, 400));
    if (to === -1 || to <= from) return next(new ErrorHandler("Invalid status change", 400));

    order.status = req.body.status;

    if (req.body.status === "Delivered") {
      order.deliveredAt = Date.now();
      order.paymentInfo.status = "Succeeded"; // COD is collected on delivery
      if (!order.paidAt) order.paidAt = Date.now();
      if (!order.sellerCredited) {
        order.sellerCredited = true;
        await Shop.updateOne({ _id: order.shopId }, { $inc: { availableBalance: round2(order.totalPrice * (1 - COMMISSION)) } });
      }
    }
    await order.save({ validateBeforeSave: false });
    await notify(order.user._id, "user", "order_status", `Your order is now: ${order.status}`, String(order._id));

    res.status(200).json({ success: true, order });
  })
);

// ---------------- buyer cancels (only while Processing) ----------------
router.put(
  "/order-cancel/:id",
  isAuthenticated,
  catchAsyncErrors(async (req, res, next) => {
    const order = await Order.findById(req.params.id);
    if (!order || order.user._id !== String(req.user._id)) return next(new ErrorHandler("Order not found", 404));
    if (order.status !== "Processing") return next(new ErrorHandler("Only orders that are still Processing can be cancelled", 400));

    // atomic claim so a double-click can't release stock twice
    const claimed = await Order.findOneAndUpdate({ _id: order._id, status: "Processing" }, { status: "Cancelled", cancelledAt: Date.now() }, { new: true });
    if (!claimed) return next(new ErrorHandler("Order is no longer cancellable", 409));

    await releaseStock(order.cart);
    let refundNote = "";
    if (isOnline(order)) {
      try {
        await refundPayment(order.paymentId, order.totalPrice);
        claimed.refundedAmount = order.totalPrice;
        claimed.paymentInfo.status = "Refunded";
        await claimed.save({ validateBeforeSave: false });
        refundNote = " The payment has been refunded.";
      } catch (e) {
        refundNote = " Automatic refund failed; support will process it manually.";
        console.error("refund failed for order", String(order._id), e.message);
      }
    }
    await notify(order.shopId, "seller", "order_cancelled", `Order ${String(order._id).slice(-6)} was cancelled by the buyer`, String(order._id));
    res.status(200).json({ success: true, message: `Order cancelled.${refundNote}`, order: claimed });
  })
);

// ---------------- buyer requests a refund (after delivery) ----------------
router.put(
  "/order-refund/:id",
  isAuthenticated,
  catchAsyncErrors(async (req, res, next) => {
    const order = await Order.findById(req.params.id);
    if (!order || order.user._id !== String(req.user._id)) return next(new ErrorHandler("Order not found", 404));
    if (order.status !== "Delivered") return next(new ErrorHandler("Only delivered orders can be refunded", 400));

    order.status = "Processing refund";
    await order.save({ validateBeforeSave: false });
    await notify(order.shopId, "seller", "refund_requested", `Refund requested for order ${String(order._id).slice(-6)}`, String(order._id));
    res.status(200).json({ success: true, order, message: "Order Refund Request successfully!" });
  })
);

// ---------------- seller accepts the refund ----------------
router.put(
  "/order-refund-success/:id",
  isSeller,
  catchAsyncErrors(async (req, res, next) => {
    const order = await Order.findById(req.params.id);
    if (!order) return next(new ErrorHandler("Order not found with this id", 404));
    if (order.shopId !== String(req.seller._id)) return next(new ErrorHandler("This order does not belong to your shop", 403));
    if (order.status !== "Processing refund" || req.body.status !== "Refund Success") {
      return next(new ErrorHandler("Invalid refund status change", 400));
    }

    const claimed = await Order.findOneAndUpdate({ _id: order._id, status: "Processing refund" }, { status: "Refund Success" }, { new: true });
    if (!claimed) return next(new ErrorHandler("Refund already processed", 409));

    let refundNote = "";
    if (isOnline(order)) {
      try {
        await refundPayment(order.paymentId, order.totalPrice);
        claimed.refundedAmount = order.totalPrice;
      } catch (e) {
        refundNote = " (provider refund failed - handle manually)";
        console.error("refund failed for order", String(order._id), e.message);
      }
    }
    await releaseStock(order.cart);
    if (order.sellerCredited) {
      await Shop.updateOne({ _id: order.shopId }, { $inc: { availableBalance: -round2(order.totalPrice * (1 - COMMISSION)) } });
    }
    claimed.paymentInfo.status = "Refunded";
    await claimed.save({ validateBeforeSave: false });
    await notify(order.user._id, "user", "refund_done", `Your refund was approved.${refundNote}`, String(order._id));

    res.status(200).json({ success: true, message: `Order Refund successfull!${refundNote}` });
  })
);

// ---------------- admin: all orders ----------------
router.get(
  "/admin-all-orders",
  isAuthenticated,
  isAdmin("Admin"),
  catchAsyncErrors(async (req, res) => {
    const orders = await Order.find().sort({ deliveredAt: -1, createdAt: -1 });
    res.status(200).json({ success: true, orders });
  })
);

module.exports = router;
