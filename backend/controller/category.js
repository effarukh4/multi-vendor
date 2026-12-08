const express = require("express");
const router = express.Router();
const catchAsyncErrors = require("../middleware/catchAsyncErrors");
const ErrorHandler = require("../utils/ErrorHandler");
const { isAuthenticated, isAdmin } = require("../middleware/auth");
const Category = require("../model/category");

router.get("/get-all-categories", catchAsyncErrors(async (req, res) => {
  const categories = await Category.find({ status: "Active" }).sort({ name: 1 });
  res.status(200).json({ success: true, categories });
}));

router.get("/admin-all-categories", isAuthenticated, isAdmin("Admin"), catchAsyncErrors(async (req, res) => {
  res.status(200).json({ success: true, categories: await Category.find().sort({ name: 1 }) });
}));

router.post("/create-category", isAuthenticated, isAdmin("Admin"), catchAsyncErrors(async (req, res) => {
  const { name, description, image, status } = req.body;
  const category = await Category.create({ name, description, image, status });
  res.status(201).json({ success: true, category });
}));

router.put("/update-category/:id", isAuthenticated, isAdmin("Admin"), catchAsyncErrors(async (req, res, next) => {
  const { name, description, image, status } = req.body;
  const category = await Category.findByIdAndUpdate(req.params.id, { name, description, image, status }, { new: true, runValidators: true });
  if (!category) return next(new ErrorHandler("Category not found", 404));
  res.status(200).json({ success: true, category });
}));

router.delete("/delete-category/:id", isAuthenticated, isAdmin("Admin"), catchAsyncErrors(async (req, res, next) => {
  const category = await Category.findByIdAndDelete(req.params.id);
  if (!category) return next(new ErrorHandler("Category not found", 404));
  res.status(200).json({ success: true, message: "Category deleted" });
}));

module.exports = router;
