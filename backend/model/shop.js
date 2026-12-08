const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const { sign } = require("../utils/jwt");

const shopSchema = new mongoose.Schema({
  name: {
    type: String,
    required: [true, "Please enter your shop name!"],
  },
  email: {
    lowercase: true,
    trim: true,
    type: String,
    required: [true, "Please enter your shop email address"],
  },
  password: {
    type: String,
    required: [true, "Please enter your password"],
    minLength: [8, "Password must be at least 8 characters"],
    select: false,
  },
  description: {
    type: String,
  },
  address: {
    type: String,
    required: true,
  },
  phoneNumber: {
    type: Number,
    required: true,
  },
  role: {
    type: String,
    default: "Seller",
  },
  avatar: {
    public_id: {
      type: String,
      required: true,
    },
    url: {
      type: String,
      required: true,
    },
  },
  zipCode: {
    type: Number,
    required: true,
  },
  withdrawMethod: {
    type: Object,
  },
  availableBalance: {
    type: Number,
    default: 0,
  },
  transections: [
    {
      amount: {
        type: Number,
        required: true,
      },
      status: {
        type: String,
        default: "Processing",
      },
      createdAt: {
        type: Date,
        default: Date.now,
      },
      updatedAt: {
        type: Date,
      },
    },
  ],
  createdAt: {
    type: Date,
    default: Date.now,
  },
  resetPasswordToken: String,
  resetPasswordTime: Date,
});

// Hash password
shopSchema.pre("save", async function () {
  // BUG FIX: the tutorial called next() without returning, then hashed anyway, which
  // re-hashed (or crashed on) an unselected password on every unrelated save().
  if (!this.isModified("password") || this.$locals.passwordHashed) return;
  this.password = await bcrypt.hash(this.password, 10);
  this.passwordChangedAt = new Date(Math.floor(Date.now() / 1000) * 1000);
});


shopSchema.add({
  isActive: { type: Boolean, default: true }, // admin can suspend an account
  passwordChangedAt: { type: Date },          // tokens issued before this are rejected
});

shopSchema.set("toJSON", {
  transform: (doc, ret) => {
    delete ret.password;
    delete ret.resetPasswordToken;
    delete ret.resetPasswordTime;
    delete ret.__v;
    return ret;
  },
});

// jwt token
shopSchema.methods.getJwtToken = function () {
  return sign(this._id, "seller");
};

// comapre password
shopSchema.methods.comparePassword = async function (enteredPassword) {
  return await bcrypt.compare(enteredPassword, this.password);
};

module.exports = mongoose.model("Shop", shopSchema);
