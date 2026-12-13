const express = require("express");
const mongoose = require("mongoose");
const crypto = require("node:crypto");
const Employee = require("../models/Employee");

const router = express.Router();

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

router.use((req, res, next) => {
  const auth = req.headers.authorization || "";
  const payload = auth.startsWith("Bearer ") ? verifyToken(auth.slice(7)) : null;
  if (!payload || payload.role !== "admin") return res.status(401).json({ message: "Authentication required. Please log in." });
  req.admin = payload;
  next();
});

function buildFilter(search) {
  const filter = {};
  if (typeof search === "string" && search.trim()) {
    const safe = search.trim().slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    filter.$or = ["name", "email", "department", "role"].map((field) => ({ [field]: { $regex: safe, $options: "i" } }));
  }
  return filter;
}

function csvCell(value) {
  let text = String(value ?? "");
  // Prevent spreadsheet formula injection for cells beginning with formula markers.
  if (/^[\s]*[=+@-]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

// Export route must be declared before /:id.
router.get("/export/csv", async (req, res) => {
  try {
    const employees = await Employee.find(buildFilter(req.query.search)).sort({ createdAt: -1 }).lean();
    const headers = ["Name", "Email", "Department", "Role", "Salary", "Created At"];
    const rows = employees.map((e) => [e.name, e.email, e.department, e.role, e.salary, e.createdAt].map(csvCell).join(","));
    const csv = [headers.map(csvCell).join(","), ...rows].join("\r\n");
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="employees.csv"');
    res.send(`\uFEFF${csv}`);
  } catch {
    res.status(500).json({ message: "Could not export employees." });
  }
});

router.get("/stats", async (req, res) => {
  try {
    const [total, totals] = await Promise.all([
      Employee.countDocuments(),
      Employee.aggregate([
        { $group: { _id: "$department", count: { $sum: 1 }, payroll: { $sum: "$salary" } } },
        { $sort: { count: -1, _id: 1 } },
      ]),
    ]);
    const payroll = totals.reduce((sum, item) => sum + item.payroll, 0);
    res.json({ total, payroll, departments: totals.length, byDepartment: totals });
  } catch {
    res.status(500).json({ message: "Could not load dashboard statistics." });
  }
});

router.get("/options", async (_req, res) => {
  try {
    const employees = await Employee.find({}, "name department role")
      .sort({ name: 1 })
      .limit(1000)
      .lean();
    res.json({ data: employees });
  } catch {
    res.status(500).json({ message: "Could not load employee options." });
  }
});

router.get("/", async (req, res) => {
  try {
    const page = Math.max(1, Math.min(100000, Number.parseInt(req.query.page, 10) || 1));
    const limit = Math.max(1, Math.min(100, Number.parseInt(req.query.limit, 10) || 10));
    const allowedSorts = new Set(["name", "email", "department", "role", "salary", "createdAt"]);
    const sortBy = allowedSorts.has(req.query.sortBy) ? req.query.sortBy : "createdAt";
    const order = req.query.order === "asc" ? 1 : -1;
    const filter = buildFilter(req.query.search);
    const [data, total] = await Promise.all([
      Employee.find(filter).sort({ [sortBy]: order, _id: 1 }).skip((page - 1) * limit).limit(limit).lean(),
      Employee.countDocuments(filter),
    ]);
    res.json({ data, total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)), sortBy, order: order === 1 ? "asc" : "desc" });
  } catch {
    res.status(500).json({ message: "Could not fetch employees." });
  }
});

router.get("/:id", async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: "Invalid employee ID." });
  try {
    const employee = await Employee.findById(req.params.id);
    if (!employee) return res.status(404).json({ message: "Employee not found." });
    res.json(employee);
  } catch { res.status(500).json({ message: "Could not fetch employee." }); }
});

router.post("/", async (req, res) => {
  try {
    const employee = await Employee.create(req.body);
    res.status(201).json(employee);
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: "This email is already registered." });
    if (error.name === "ValidationError" || error.name === "CastError") return res.status(400).json({ message: error.message });
    res.status(500).json({ message: "Could not create employee." });
  }
});

router.put("/:id", async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: "Invalid employee ID." });
  try {
    const employee = await Employee.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true, strict: "throw" });
    if (!employee) return res.status(404).json({ message: "Employee not found." });
    res.json(employee);
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: "This email is already registered." });
    if (error.name === "ValidationError" || error.name === "CastError" || error.name === "StrictModeError") return res.status(400).json({ message: error.message });
    res.status(500).json({ message: "Could not update employee." });
  }
});

router.delete("/:id", async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: "Invalid employee ID." });
  try {
    const employee = await Employee.findByIdAndDelete(req.params.id);
    if (!employee) return res.status(404).json({ message: "Employee not found." });
    res.json({ message: "Employee deleted successfully." });
  } catch { res.status(500).json({ message: "Could not delete employee." }); }
});

module.exports = router;
