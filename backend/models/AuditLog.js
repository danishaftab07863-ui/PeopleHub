const mongoose = require('mongoose');
const schema = new mongoose.Schema({
  action: { type: String, required: true, trim: true, maxlength: 100 },
  entityType: { type: String, required: true, trim: true, maxlength: 80 },
  entityId: { type: String, default: '' },
  details: { type: String, trim: true, maxlength: 1000, default: '' },
  actor: { type: String, default: 'admin' },
  ip: { type: String, maxlength: 100, default: '' }
}, { timestamps: true });
schema.index({ createdAt: -1 });
module.exports = mongoose.model('AuditLog', schema);
