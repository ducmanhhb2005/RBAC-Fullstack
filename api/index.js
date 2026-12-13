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
    const uri = process.env.MONGODB_URI;
    // Vercel's Atlas integration provides a cluster URI without a database name.
    const useDefault = uri.startsWith("mongodb+srv://") && new URL(uri).pathname.length <= 1;
    connectionPromise = mongoose.connect(uri, useDefault ? { dbName: "it4409_rbac" } : {});
  }
  try {
    await connectionPromise;
  } finally {
    connectionPromise = undefined;
  }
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
