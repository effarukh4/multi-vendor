const express = require("express");
const bcrypt = require("bcryptjs");
const cloudinary = require("cloudinary");
const router = express.Router();
const sendMail = require("../utils/sendMail");
const Shop = require("../model/shop");
const { isAuthenticated, isSeller, isAdmin } = require("../middleware/auth");
const catchAsyncErrors = require("../middleware/catchAsyncErrors");
const ErrorHandler = require("../utils/ErrorHandler");
const sendShopToken = require("../utils/shopToken");
const { clearAuthCookie } = require("../utils/cookies");
const { publicShop } = require("../utils/publicShop");
const v = require("../utils/validate");
const { createPending, consumePending, frontendUrl } = require("../services/registration");

const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 10);

const num = (x, field) => {
  const n = Number(x);
  if (!Number.isFinite(n)) throw new ErrorHandler(`${field} must be a number`, 400);
  return n;
};

// ---------- register shop (step 1) ----------
router.post(
  "/create-shop",
  catchAsyncErrors(async (req, res, next) => {
    const name = v.text(req.body.name, "Shop name", { max: 80 });
    const email = v.email(req.body.email);
    const password = v.password(req.body.password);
    const avatar = v.imageDataUrl(req.body.avatar, "Shop avatar");
    const address = v.text(req.body.address, "Address", { max: 200 });
    const phoneNumber = num(req.body.phoneNumber, "Phone number");
    const zipCode = num(req.body.zipCode, "Zip code");

    if (await Shop.findOne({ email })) return next(new ErrorHandler("User already exists", 400));

    const token = await createPending("seller", email, {
      name, passwordHash: await bcrypt.hash(password, 10), avatar, address, phoneNumber, zipCode,
    });

    try {
      await sendMail({
        email,
        subject: "Activate your Shop",
        message: `Hello ${name}, please click on the link to activate your shop (valid 15 minutes): ${frontendUrl()}/seller/activation/${token}`,
      });
    } catch (e) {
      return next(new ErrorHandler("Could not send the activation e-mail", 500));
    }
    res.status(201).json({ success: true, message: `please check your email:- ${email} to activate your shop!` });
  })
);

// ---------- register shop (step 2) ----------
router.post(
  "/activation",
  catchAsyncErrors(async (req, res, next) => {
    const pending = await consumePending("seller", req.body.activation_token);
    if (!pending) return next(new ErrorHandler("Activation link is invalid or has expired", 400));

    const d = pending.data;
    if (await Shop.findOne({ email: pending.email })) return next(new ErrorHandler("User already exists", 400));

    const up = await cloudinary.v2.uploader.upload(d.avatar, { folder: "avatars" });
    const shop = new Shop({
      name: d.name, email: pending.email, password: d.passwordHash,
      avatar: { public_id: up.public_id, url: up.secure_url },
      zipCode: d.zipCode, address: d.address, phoneNumber: d.phoneNumber,
    });
    shop.$locals.passwordHashed = true;
    await shop.save();

    sendShopToken(shop, 201, res);
  })
);

// ---------- login ----------
router.post(
  "/login-shop",
  catchAsyncErrors(async (req, res, next) => {
    const { email, password } = req.body;
    if (typeof email !== "string" || typeof password !== "string" || !email || !password) {
      return next(new ErrorHandler("Please provide the all fields!", 400));
    }
    const shop = await Shop.findOne({ email: email.trim().toLowerCase() }).select("+password");
    const ok = await bcrypt.compare(password, shop ? shop.password : DUMMY_HASH);
    if (!shop || !ok) return next(new ErrorHandler("Invalid email or password", 401));
    if (shop.isActive === false) return next(new ErrorHandler("This shop has been suspended", 403));

    sendShopToken(shop, 200, res);
  })
);

// ---------- session ----------
router.get("/getSeller", isSeller, (req, res) => {
  res.status(200).json({ success: true, seller: req.seller });
});

router.get("/logout", (req, res) => {
  clearAuthCookie(res, "seller_token");
  res.status(200).json({ success: true, message: "Log out successful!" });
});

// ---------- PUBLIC shop page: whitelisted fields only ----------
// (the tutorial returned the whole document: e-mail, balance, bank/withdraw details, transactions)
router.get(
  "/get-shop-info/:id",
  catchAsyncErrors(async (req, res, next) => {
    const shop = await Shop.findById(req.params.id);
    if (!shop || shop.isActive === false) return next(new ErrorHandler("Shop not found", 404));
    res.status(200).json({ success: true, shop: publicShop(shop) });
  })
);

// ---------- seller profile ----------
router.put(
  "/update-shop-avatar",
  isSeller,
  catchAsyncErrors(async (req, res, next) => {
    v.imageDataUrl(req.body.avatar, "Shop avatar");
    const shop = await Shop.findById(req.seller._id);
    const up = await cloudinary.v2.uploader.upload(req.body.avatar, { folder: "avatars", width: 150 });
    const old = shop.avatar && shop.avatar.public_id;
    shop.avatar = { public_id: up.public_id, url: up.secure_url };
    await shop.save();
    if (old) await cloudinary.v2.uploader.destroy(old).catch(() => {});
    res.status(200).json({ success: true, seller: shop });
  })
);

router.put(
  "/update-seller-info",
  isSeller,
  catchAsyncErrors(async (req, res) => {
    const shop = await Shop.findById(req.seller._id);
    shop.name = v.text(req.body.name, "Shop name", { max: 80 });
    shop.description = v.str(req.body.description).slice(0, 1000);
    shop.address = v.text(req.body.address, "Address", { max: 200 });
    shop.phoneNumber = num(req.body.phoneNumber, "Phone number");
    shop.zipCode = num(req.body.zipCode, "Zip code");
    await shop.save();
    res.status(200).json({ success: true, shop });
  })
);

router.put(
  "/update-payment-methods",
  isSeller,
  catchAsyncErrors(async (req, res) => {
    const m = req.body.withdrawMethod || {};
    // whitelist: only these keys are stored
    const withdrawMethod = {
      bankName: v.str(m.bankName), bankCountry: v.str(m.bankCountry), bankSwiftCode: m.bankSwiftCode,
      bankAccountNumber: m.bankAccountNumber, bankHolderName: v.str(m.bankHolderName),
      bankAddress: v.str(m.bankAddress),
    };
    const seller = await Shop.findByIdAndUpdate(req.seller._id, { withdrawMethod }, { new: true });
    res.status(200).json({ success: true, seller });
  })
);

router.delete(
  "/delete-withdraw-method/",
  isSeller,
  catchAsyncErrors(async (req, res) => {
    const seller = await Shop.findByIdAndUpdate(req.seller._id, { withdrawMethod: null }, { new: true });
    res.status(200).json({ success: true, seller });
  })
);

// ---------- admin ----------
router.get(
  "/admin-all-sellers",
  isAuthenticated,
  isAdmin("Admin"),
  catchAsyncErrors(async (req, res) => {
    res.status(200).json({ success: true, sellers: await Shop.find().sort({ createdAt: -1 }) });
  })
);

router.delete(
  "/delete-seller/:id",
  isAuthenticated,
  isAdmin("Admin"),
  catchAsyncErrors(async (req, res, next) => {
    const seller = await Shop.findById(req.params.id);
    if (!seller) return next(new ErrorHandler("Seller is not available with this id", 404));
    await Shop.findByIdAndDelete(req.params.id);
    res.status(200).json({ success: true, message: "Seller deleted successfully!" });
  })
);

router.put(
  "/admin-set-status/:id",
  isAuthenticated,
  isAdmin("Admin"),
  catchAsyncErrors(async (req, res, next) => {
    if (typeof req.body.isActive !== "boolean") return next(new ErrorHandler("isActive must be true or false", 400));
    const shop = await Shop.findById(req.params.id);
    if (!shop) return next(new ErrorHandler("Seller not found", 404));
    shop.isActive = req.body.isActive;
    await shop.save();
    res.status(200).json({ success: true, seller: shop });
  })
);

module.exports = router;
