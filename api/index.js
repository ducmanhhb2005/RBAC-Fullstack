const mongoose = require("mongoose");
require("dotenv").config();
const app = require("../backend/server");

let connectionPromise;

async function ensureMongoConnection() {
  if (mongoose.connection.readyState === 1) return;
  if (!process.env.MONGODB_URI) {
    throw new Error("MONGODB_URI is not configured");
  }
  if (!connectionPromise) {
    connectionPromise = mongoose.connect(process.env.MONGODB_URI);
  }
  await connectionPromise;
}

module.exports = async (req, res) => {
  try {
    await ensureMongoConnection();
    return app(req, res);
  } catch (error) {
    console.error("MongoDB Error:", error.message);
    return res.status(500).json({
      error: {
        code: "INTERNAL_ERROR",
        message: "Đã có lỗi phía server. Vui lòng thử lại sau.",
      },
    });
  }
};
