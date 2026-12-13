const mongoose = require('mongoose');
const schema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 120 },
  message: { type: String, required: true, trim: true, maxlength: 1000 },
  type: { type: String, enum: ['info', 'success', 'warning', 'leave', 'payroll', 'system'], default: 'info' },
  read: { type: Boolean, default: false },
  relatedEmployee: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', default: null },
  createdBy: { type: String, default: 'admin' }
}, { timestamps: true });
module.exports = mongoose.model('Notification', schema);
