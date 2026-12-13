const mongoose = require('mongoose');
const schema = new mongoose.Schema({
  employee: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true, index: true },
  date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  status: { type: String, enum: ['Present', 'Absent', 'Late', 'Half Day'], required: true },
  notes: { type: String, trim: true, maxlength: 300, default: '' },
  markedBy: { type: String, default: 'admin' }
}, { timestamps: true });
schema.index({ employee: 1, date: 1 }, { unique: true });
module.exports = mongoose.model('Attendance', schema);
