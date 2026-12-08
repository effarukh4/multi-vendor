// Vercel serverless entry: every request is rewritten here (see vercel.json).
// The Express app is created once per warm instance and the MongoDB connection is reused.
const app = require("../app"); // loads dotenv in non-production
require("../config/cloudinary");
const connectDatabase = require("../db/Database");

module.exports = async (req, res) => {
  try {
    await connectDatabase();
  } catch (e) {
    console.error("DB connection failed:", e.message);
    res.statusCode = 503;
    res.setHeader("Content-Type", "application/json");
    return res.end(JSON.stringify({ success: false, message: "Service temporarily unavailable" }));
  }
  return app(req, res);
};
