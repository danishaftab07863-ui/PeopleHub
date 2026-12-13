const mongoose = require('mongoose');
const schema = new mongoose.Schema({
  employee: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true, index: true },
  month: { type: String, required: true, match: /^\d{4}-(0[1-9]|1[0-2])$/ },
  baseSalary: { type: Number, required: true, min: 0, max: 1000000000 },
  allowances: { type: Number, default: 0, min: 0, max: 1000000000 },
  deductions: { type: Number, default: 0, min: 0, max: 1000000000 },
  netSalary: { type: Number, required: true, min: 0 },
  notes: { type: String, trim: true, maxlength: 500, default: '' },
  createdBy: { type: String, default: 'admin' }
}, { timestamps: true });
schema.index({ employee: 1, month: 1 }, { unique: true });
module.exports = mongoose.model('Payroll', schema);
