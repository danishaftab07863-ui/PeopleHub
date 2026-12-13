const mongoose = require("mongoose");

const employeeSchema = new mongoose.Schema({
  name: { type: String, required: [true, "Employee name is required"], trim: true, minlength: [2, "Name must contain at least 2 characters"], maxlength: [80, "Name cannot exceed 80 characters"], match: [/^[\p{L} .'-]+$/u, "Name contains unsupported characters"] },
  email: { type: String, required: [true, "Email is required"], unique: true, lowercase: true, trim: true, maxlength: 254, match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Please enter a valid email"] },
  department: { type: String, required: [true, "Department is required"], trim: true, minlength: 2, maxlength: 80 },
  role: { type: String, required: [true, "Role is required"], trim: true, minlength: 2, maxlength: 80 },
  salary: { type: Number, required: [true, "Salary is required"], min: [0, "Salary cannot be negative"], max: [1000000000, "Salary is too high"], validate: { validator: Number.isFinite, message: "Salary must be a valid number" } },
}, { timestamps: true, strict: "throw" });

module.exports = mongoose.model("Employee", employeeSchema);
