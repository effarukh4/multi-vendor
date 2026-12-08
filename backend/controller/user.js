const express = require("express");
const bcrypt = require("bcryptjs");
const cloudinary = require("cloudinary");
const router = express.Router();
const User = require("../model/user");
const ErrorHandler = require("../utils/ErrorHandler");
const catchAsyncErrors = require("../middleware/catchAsyncErrors");
const sendMail = require("../utils/sendMail");
const sendToken = require("../utils/jwtToken");
const v = require("../utils/validate");
const { clearAuthCookie } = require("../utils/cookies");
const { createPending, consumePending, frontendUrl } = require("../services/registration");
const { isAuthenticated, isAdmin, isUserOrSeller } = require("../middleware/auth");

// Compared against when the e-mail is unknown so "no such user" and "wrong password"
// take the same time and return the same message (no account enumeration).
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 10);
const BAD_LOGIN = "Invalid email or password";

// ---------- register (step 1: e-mail a single-use link) ----------
router.post(
  "/create-user",
  catchAsyncErrors(async (req, res, next) => {
    const name = v.text(req.body.name, "Name", { max: 80 });
    const email = v.email(req.body.email);
    const password = v.password(req.body.password);
    const avatar = v.imageDataUrl(req.body.avatar, "Avatar");

    if (await User.findOne({ email })) return next(new ErrorHandler("User already exists", 400));

    // password is hashed NOW; the e-mailed link carries only a random token
    const token = await createPending("user", email, { name, passwordHash: await bcrypt.hash(password, 10), avatar });

    try {
      await sendMail({
        email,
        subject: "Activate your account",
        message: `Hello ${name}, please click on the link to activate your account (valid 15 minutes): ${frontendUrl()}/activation/${token}`,
      });
    } catch (error) {
      return next(new ErrorHandler("Could not send the activation e-mail", 500));
    }
    res.status(201).json({ success: true, message: `please check your email:- ${email} to activate your account!` });
  })
);

// ---------- register (step 2: activate) ----------
router.post(
  "/activation",
  catchAsyncErrors(async (req, res, next) => {
    const pending = await consumePending("user", req.body.activation_token);
    if (!pending) return next(new ErrorHandler("Activation link is invalid or has expired", 400));

    const { name, passwordHash, avatar } = pending.data;
    if (await User.findOne({ email: pending.email })) return next(new ErrorHandler("User already exists", 400));

    const myCloud = await cloudinary.v2.uploader.upload(avatar, { folder: "avatars" });
    const user = new User({
      name,
      email: pending.email,
      password: passwordHash,
      avatar: { public_id: myCloud.public_id, url: myCloud.secure_url },
    });
    user.$locals.passwordHashed = true; // already a bcrypt hash: do not hash again
    await user.save();

    sendToken(user, 201, res);
  })
);

// ---------- login ----------
router.post(
  "/login-user",
  catchAsyncErrors(async (req, res, next) => {
    const { email, password } = req.body;
    if (typeof email !== "string" || typeof password !== "string" || !email || !password) {
      return next(new ErrorHandler("Please provide the all fields!", 400));
    }

    const user = await User.findOne({ email: email.trim().toLowerCase() }).select("+password");
    const ok = await bcrypt.compare(password, user ? user.password : DUMMY_HASH);
    if (!user || !ok) return next(new ErrorHandler(BAD_LOGIN, 401));
    if (user.isActive === false) return next(new ErrorHandler("This account has been suspended", 403));

    sendToken(user, 200, res);
  })
);

// ---------- session ----------
router.get("/getuser", isAuthenticated, (req, res) => {
  res.status(200).json({ success: true, user: req.user });
});

router.get("/logout", (req, res) => {
  clearAuthCookie(res, "token");
  res.status(200).json({ success: true, message: "Log out successful!" });
});

// ---------- profile ----------
router.put(
  "/update-user-info",
  isAuthenticated,
  catchAsyncErrors(async (req, res, next) => {
    // BUG FIX: the tutorial looked the user up by the e-mail in the BODY, so the profile
    // being edited was not tied to the logged-in session. Now it is always req.user.
    const user = await User.findById(req.user._id).select("+password");
    if (typeof req.body.password !== "string" || !(await user.comparePassword(req.body.password))) {
      return next(new ErrorHandler("Please provide the correct password", 400));
    }

    const email = v.email(req.body.email);
    if (email !== user.email && (await User.findOne({ email }))) {
      return next(new ErrorHandler("That e-mail is already in use", 400));
    }
    user.name = v.text(req.body.name, "Name", { max: 80 });
    user.email = email;
    if (req.body.phoneNumber !== undefined && req.body.phoneNumber !== "") {
      const phone = Number(req.body.phoneNumber);
      if (!Number.isFinite(phone)) return next(new ErrorHandler("Invalid phone number", 400));
      user.phoneNumber = phone;
    }
    await user.save();
    res.status(200).json({ success: true, user });
  })
);

router.put(
  "/update-avatar",
  isAuthenticated,
  catchAsyncErrors(async (req, res, next) => {
    const user = await User.findById(req.user._id);
    if (req.body.avatar) {
      v.imageDataUrl(req.body.avatar, "Avatar");
      // upload first, delete the old one only afterwards (a failed upload no longer loses the avatar)
      const up = await cloudinary.v2.uploader.upload(req.body.avatar, { folder: "avatars", width: 150 });
      const old = user.avatar && user.avatar.public_id;
      user.avatar = { public_id: up.public_id, url: up.secure_url };
      await user.save();
      if (old) await cloudinary.v2.uploader.destroy(old).catch(() => {});
    }
    res.status(200).json({ success: true, user });
  })
);

const pickAddress = (b) => ({
  country: b.country, city: b.city, address1: b.address1, address2: b.address2,
  zipCode: b.zipCode, addressType: b.addressType,
});

router.put(
  "/update-user-addresses",
  isAuthenticated,
  catchAsyncErrors(async (req, res, next) => {
    const user = await User.findById(req.user._id);
    const data = pickAddress(req.body);
    if (!data.addressType || !data.address1 || !data.city || !data.country) {
      return next(new ErrorHandler("Please fill in all address fields", 400));
    }
    if (user.addresses.find((a) => a.addressType === data.addressType)) {
      return next(new ErrorHandler(`${data.addressType} address already exists`, 400));
    }
    if (user.addresses.length >= 10) return next(new ErrorHandler("Address limit reached", 400));
    user.addresses.push(data);
    await user.save();
    res.status(200).json({ success: true, user });
  })
);

router.delete(
  "/delete-user-address/:id",
  isAuthenticated,
  catchAsyncErrors(async (req, res) => {
    await User.updateOne({ _id: req.user._id }, { $pull: { addresses: { _id: req.params.id } } });
    res.status(200).json({ success: true, user: await User.findById(req.user._id) });
  })
);

router.put(
  "/update-user-password",
  isAuthenticated,
  catchAsyncErrors(async (req, res, next) => {
    const { oldPassword, newPassword, confirmPassword } = req.body;
    const user = await User.findById(req.user._id).select("+password");

    if (typeof oldPassword !== "string" || !(await user.comparePassword(oldPassword))) {
      return next(new ErrorHandler("Old password is incorrect!", 400));
    }
    if (newPassword !== confirmPassword) return next(new ErrorHandler("Password doesn't matched with each other!", 400));
    v.password(newPassword);
    if (newPassword === oldPassword) return next(new ErrorHandler("New password must differ from the old one", 400));

    user.password = newPassword;
    await user.save(); // hook sets passwordChangedAt => every OTHER device's token stops working

    sendToken(user, 200, res, "Password updated successfully!"); // fresh cookie keeps THIS device logged in
  })
);

// Minimal public profile (name + avatar) for chat. Never e-mail/phone/addresses.
router.get(
  "/user-info/:id",
  isUserOrSeller,
  catchAsyncErrors(async (req, res, next) => {
    const user = await User.findById(req.params.id);
    if (!user) return next(new ErrorHandler("User not found", 404));
    res.status(200).json({ success: true, user: { _id: user._id, name: user.name, avatar: user.avatar } });
  })
);

// ---------- admin ----------
router.get(
  "/admin-all-users",
  isAuthenticated,
  isAdmin("Admin"),
  catchAsyncErrors(async (req, res) => {
    res.status(200).json({ success: true, users: await User.find().sort({ createdAt: -1 }) });
  })
);

router.delete(
  "/delete-user/:id",
  isAuthenticated,
  isAdmin("Admin"),
  catchAsyncErrors(async (req, res, next) => {
    const user = await User.findById(req.params.id);
    if (!user) return next(new ErrorHandler("User is not available with this id", 404));
    if (user.role === "Admin" || String(user._id) === String(req.user._id)) {
      return next(new ErrorHandler("Admin accounts cannot be deleted here", 403));
    }
    if (user.avatar && user.avatar.public_id) await cloudinary.v2.uploader.destroy(user.avatar.public_id).catch(() => {});
    await User.findByIdAndDelete(req.params.id);
    res.status(200).json({ success: true, message: "User deleted successfully!" });
  })
);

// suspend / re-activate an account (suspended users are rejected on their very next request)
router.put(
  "/admin-set-status/:id",
  isAuthenticated,
  isAdmin("Admin"),
  catchAsyncErrors(async (req, res, next) => {
    if (typeof req.body.isActive !== "boolean") return next(new ErrorHandler("isActive must be true or false", 400));
    const user = await User.findById(req.params.id);
    if (!user) return next(new ErrorHandler("User not found", 404));
    if (user.role === "Admin") return next(new ErrorHandler("Admin accounts cannot be suspended", 403));
    user.isActive = req.body.isActive;
    await user.save();
    res.status(200).json({ success: true, user });
  })
);

module.exports = router;
