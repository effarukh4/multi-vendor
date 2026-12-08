const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const { sign } = require("../utils/jwt");

const userSchema = new mongoose.Schema({
  name:{
    type: String,
    required: [true, "Please enter your name!"],
  },
  email:{
    lowercase: true,
    trim: true,
    type: String,
    required: [true, "Please enter your email!"],
  },
  password:{
    type: String,
    required: [true, "Please enter your password"],
    minLength: [8, "Password must be at least 8 characters"],
    select: false,
  },
  phoneNumber:{
    type: Number,
  },
  addresses:[
    {
      country: {
        type: String,
      },
      city:{
        type: String,
      },
      address1:{
        type: String,
      },
      address2:{
        type: String,
      },
      zipCode:{
        type: Number,
      },
      addressType:{
        type: String,
      },
    }
  ],
  role:{
    type: String,
    default: "user",
  },
  avatar:{
    public_id: {
      type: String,
      required: true,
    },
    url: {
      type: String,
      required: true,
    },
 },
 createdAt:{
  type: Date,
  default: Date.now,
 },
 resetPasswordToken: String,
 resetPasswordTime: Date,
});


//  Hash password
userSchema.pre("save", async function () {
  // BUG FIX: the tutorial called next() without returning, then hashed anyway, which
  // re-hashed (or crashed on) an unselected password on every unrelated save().
  if (!this.isModified("password") || this.$locals.passwordHashed) return;
  this.password = await bcrypt.hash(this.password, 10);
  this.passwordChangedAt = new Date(Math.floor(Date.now() / 1000) * 1000);
});


userSchema.add({
  isActive: { type: Boolean, default: true }, // admin can suspend an account
  passwordChangedAt: { type: Date },          // tokens issued before this are rejected
});

userSchema.set("toJSON", {
  transform: (doc, ret) => {
    delete ret.password;
    delete ret.resetPasswordToken;
    delete ret.resetPasswordTime;
    delete ret.__v;
    return ret;
  },
});

// jwt token
userSchema.methods.getJwtToken = function () {
  return sign(this._id, "user");
};

// compare password
userSchema.methods.comparePassword = async function (enteredPassword) {
  return await bcrypt.compare(enteredPassword, this.password);
};

module.exports = mongoose.model("User", userSchema);
