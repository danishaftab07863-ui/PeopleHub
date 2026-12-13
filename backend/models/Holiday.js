const mongoose = require('mongoose');
const schema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  description: { type: String, trim: true, maxlength: 500, default: '' },
  createdBy: { type: String, default: 'admin' }
}, { timestamps: true });
schema.index({ date: 1, name: 1 }, { unique: true });
module.exports = mongoose.model('Holiday', schema);
