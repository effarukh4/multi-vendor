const mongoose = require("mongoose");

let connecting;

// Safe to call many times: serverless platforms (Vercel) re-enter on warm invocations.
const connectDatabase = async () => {
  if (!process.env.DB_URL) throw new Error("DB_URL is not set. Copy config/.env.example to config/.env");
  if (mongoose.connection.readyState === 1) return mongoose.connection;
  if (!connecting) {
    connecting = mongoose.connect(process.env.DB_URL, { serverSelectionTimeoutMS: 8000 }).catch((e) => {
      connecting = undefined; // allow a retry on the next request
      throw e;
    });
  }
  await connecting;
  console.log(`MongoDB connected: ${mongoose.connection.host}`);
  return mongoose.connection;
};

module.exports = connectDatabase;
