require("node:dns").setServers(["8.8.8.8", "1.1.1.1"]);
require("dotenv").config();

const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const employeeRoutes = require("./routes/employeeRoutes");
const featureRoutes = require("./routes/featureRoutes");
const crypto = require("node:crypto");

const app = express();
const PORT = Number(process.env.PORT) || 5000;
const FRONTEND_ORIGIN = process.env.FRONTEND_ORIGIN || "http://localhost:5173";
const allowedOrigins = new Set([
  FRONTEND_ORIGIN,
  "http://localhost:5173",
  "http://127.0.0.1:5173",
]);

app.disable("x-powered-by");
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  next();
});
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.has(origin)) return callback(null, true);
    return callback(new Error("Origin is not allowed by CORS."));
  },
}));
app.use(express.json({ limit: "20kb" }));

app.get("/", (_req, res) => res.json({ message: "Employee Management System API is running" }));

function safeEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

function createToken(payload) {
  const secret = process.env.JWT_SECRET;
  if (!secret || Buffer.byteLength(secret) < 32) {
    throw new Error("JWT_SECRET must be set to a random value of at least 32 characters.");
  }
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify({ ...payload, iat: now, exp: now + 8 * 60 * 60 })).toString("base64url");
  const unsigned = `${header}.${body}`;
  const signature = crypto.createHmac("sha256", secret).update(unsigned).digest("base64url");
  return `${unsigned}.${signature}`;
}

function verifyToken(token) {
  const secret = process.env.JWT_SECRET;
  if (!secret || Buffer.byteLength(secret) < 32) return null;
  const parts = String(token || "").split(".");
  if (parts.length !== 3) return null;
  const unsigned = `${parts[0]}.${parts[1]}`;
  const expected = crypto.createHmac("sha256", secret).update(unsigned).digest();
  let supplied;
  try { supplied = Buffer.from(parts[2], "base64url"); } catch { return null; }
  if (expected.length !== supplied.length || !crypto.timingSafeEqual(expected, supplied)) return null;
  try {
    const header = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    if (header.alg !== "HS256" || !payload.exp || payload.exp <= Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch { return null; }
}

const loginAttempts = new Map();
app.post("/api/auth/login", (req, res) => {
  const ip = req.ip || req.socket.remoteAddress || "unknown";
  const now = Date.now();
  const record = loginAttempts.get(ip) || { count: 0, until: now + 15 * 60 * 1000 };
  if (record.until < now) { record.count = 0; record.until = now + 15 * 60 * 1000; }
  if (record.count >= 10) return res.status(429).json({ message: "Too many login attempts. Please try again in 15 minutes." });

  const { email, password } = req.body || {};
  const adminEmail = process.env.ADMIN_EMAIL;
  const adminPassword = process.env.ADMIN_PASSWORD;
  if (!adminEmail || !adminPassword || !process.env.JWT_SECRET) {
    return res.status(503).json({ message: "Admin login is not configured. Set ADMIN_EMAIL, ADMIN_PASSWORD and JWT_SECRET in backend/.env." });
  }
  if (!safeEqual(String(email || "").trim().toLowerCase(), adminEmail.trim().toLowerCase()) || !safeEqual(String(password || ""), adminPassword)) {
    record.count += 1;
    loginAttempts.set(ip, record);
    return res.status(401).json({ message: "Invalid email or password." });
  }
  loginAttempts.delete(ip);
  try {
    return res.json({ token: createToken({ sub: adminEmail, role: "admin" }), user: { email: adminEmail, role: "admin" } });
  } catch (error) {
    return res.status(503).json({ message: error.message });
  }
});

app.get("/api/auth/me", (req, res) => {
  const auth = req.headers.authorization || "";
  const payload = auth.startsWith("Bearer ") ? verifyToken(auth.slice(7)) : null;
  if (!payload || payload.role !== "admin") return res.status(401).json({ message: "Please log in again." });
  res.json({ user: { email: payload.sub, role: payload.role } });
});

app.use("/api/employees", employeeRoutes);
app.use("/api/features", featureRoutes);

app.use((err, _req, res, _next) => {
  console.error("Unhandled request error:", err.message);
  res.status(500).json({ message: "An unexpected server error occurred." });
});

async function startServer() {
  try {
    if (!process.env.MONGO_URI) throw new Error("MONGO_URI is missing from backend/.env");
    if (!process.env.JWT_SECRET || Buffer.byteLength(process.env.JWT_SECRET) < 32) {
      throw new Error("JWT_SECRET must be set in backend/.env and be at least 32 characters long");
    }
    if (!process.env.ADMIN_EMAIL || !process.env.ADMIN_PASSWORD) {
      throw new Error("ADMIN_EMAIL and ADMIN_PASSWORD must be set in backend/.env");
    }
    await mongoose.connect(process.env.MONGO_URI);
    console.log("MongoDB connected successfully!");
    app.listen(PORT, () => console.log(`Employee Management System API running at http://localhost:${PORT}`));
  } catch (error) {
    console.error("Server startup failed:", error.message);
    process.exitCode = 1;
  }
}

startServer();
