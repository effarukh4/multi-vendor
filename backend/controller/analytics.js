const express = require("express");
const router = express.Router();
const catchAsyncErrors = require("../middleware/catchAsyncErrors");
const { isAuthenticated, isAdmin, isSeller } = require("../middleware/auth");
const User = require("../model/user");
const Shop = require("../model/shop");
const Product = require("../model/product");
const Order = require("../model/order");
const Payment = require("../model/payment");

const LOW = Number(process.env.LOW_STOCK_THRESHOLD || 5);
const byStatus = (rows) => Object.fromEntries(rows.map((r) => [r._id, r.count]));

// Platform-wide dashboard metrics
router.get("/admin", isAuthenticated, isAdmin("Admin"), catchAsyncErrors(async (req, res) => {
  const [buyers, sellers, products, orders, statuses, revenue, paid, topSellers, lowStock] = await Promise.all([
    User.countDocuments({ role: { $ne: "Admin" } }),
    Shop.countDocuments(),
    Product.countDocuments(),
    Order.countDocuments(),
    Order.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
    Order.aggregate([{ $match: { status: "Delivered" } }, { $group: { _id: null, total: { $sum: "$totalPrice" } } }]),
    Payment.aggregate([{ $match: { status: { $in: ["Paid", "Partially Refunded", "Refunded"] } } }, { $group: { _id: null, total: { $sum: "$amount" }, refunded: { $sum: "$refundedAmount" } } }]),
    Order.aggregate([
      { $match: { status: "Delivered" } },
      { $group: { _id: "$shopId", revenue: { $sum: "$totalPrice" }, orders: { $sum: 1 } } },
      { $sort: { revenue: -1 } }, { $limit: 5 },
    ]),
    Product.countDocuments({ stock: { $lte: LOW } }),
  ]);
  res.status(200).json({
    success: true,
    stats: {
      buyers, sellers, products, orders,
      ordersByStatus: byStatus(statuses),
      deliveredRevenue: revenue[0]?.total || 0,
      paymentVolume: paid[0]?.total || 0, // gross money received
      refundedAmount: paid[0]?.refunded || 0,
      netPaymentVolume: Math.round(((paid[0]?.total || 0) - (paid[0]?.refunded || 0)) * 100) / 100,
      topSellers, lowStockProducts: lowStock,
    },
  });
}));

// One seller's own dashboard metrics
router.get("/seller", isSeller, catchAsyncErrors(async (req, res) => {
  const shopId = String(req.seller._id);
  const [products, statuses, sales, best, low, recent] = await Promise.all([
    Product.countDocuments({ shopId }),
    Order.aggregate([{ $match: { shopId } }, { $group: { _id: "$status", count: { $sum: 1 } } }]),
    Order.aggregate([{ $match: { shopId, status: "Delivered" } }, { $group: { _id: null, total: { $sum: "$totalPrice" } } }]),
    Product.find({ shopId }).sort({ sold_out: -1 }).limit(5).select("name sold_out stock"),
    Product.find({ shopId, stock: { $lte: LOW } }).select("name stock"),
    Order.find({ shopId }).sort({ createdAt: -1 }).limit(5),
  ]);
  const s = byStatus(statuses);
  res.status(200).json({
    success: true,
    analytics: {
      totalProducts: products,
      totalOrders: Object.values(s).reduce((a, b) => a + b, 0),
      pendingOrders: s["Processing"] || 0,
      completedOrders: s["Delivered"] || 0,
      ordersByStatus: s,
      totalSales: sales[0]?.total || 0,
      bestSelling: best, lowStock: low, recentOrders: recent,
    },
  });
}));

module.exports = router;
