const express = require('express');
const crypto = require('node:crypto');
const mongoose = require('mongoose');
const Employee = require('../models/Employee');
const Notification = require('../models/Notification');
const Payroll = require('../models/Payroll');
const Attendance = require('../models/Attendance');
const Holiday = require('../models/Holiday');
const AuditLog = require('../models/AuditLog');
const Leave = require('../models/Leave');

const router = express.Router();
function verifyToken(token) {
  const secret = process.env.JWT_SECRET;
  if (!secret || Buffer.byteLength(secret) < 32) return null;
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return null;
  const unsigned = `${parts[0]}.${parts[1]}`;
  const expected = crypto.createHmac('sha256', secret).update(unsigned).digest();
  let supplied;
  try { supplied = Buffer.from(parts[2], 'base64url'); } catch { return null; }
  if (expected.length !== supplied.length || !crypto.timingSafeEqual(expected, supplied)) return null;
  try {
    const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    if (header.alg !== 'HS256' || !payload.exp || payload.exp <= Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch { return null; }
}
router.use((req, res, next) => {
  const auth = req.headers.authorization || '';
  const user = auth.startsWith('Bearer ') ? verifyToken(auth.slice(7)) : null;
  if (!user || user.role !== 'admin') return res.status(401).json({ message: 'Authentication required. Please log in.' });
  req.admin = user;
  next();
});
async function audit(req, action, entityType, entityId = '', details = '') {
  try { await AuditLog.create({ action, entityType, entityId: String(entityId || ''), details, actor: req.admin?.sub || 'admin', ip: req.ip || '' }); }
  catch (error) { console.error('Audit log write failed:', error.message); }
}
function validId(id) { return mongoose.isValidObjectId(id); }

// Notifications
router.get('/notifications', async (_req, res) => {
  try {
    const data = await Notification.find().sort({ createdAt: -1 }).limit(100).populate('relatedEmployee', 'name email').lean();
    res.json({ data, unread: data.filter((n) => !n.read).length });
  } catch { res.status(500).json({ message: 'Could not load notifications.' }); }
});
router.post('/notifications', async (req, res) => {
  try {
    const { title, message, type = 'info', relatedEmployee = null } = req.body || {};
    if (!title?.trim() || !message?.trim()) return res.status(400).json({ message: 'Title and message are required.' });
    if (relatedEmployee && !validId(relatedEmployee)) return res.status(400).json({ message: 'Invalid employee ID.' });
    const item = await Notification.create({ title, message, type, relatedEmployee, createdBy: req.admin.sub });
    await audit(req, 'CREATE', 'Notification', item._id, title);
    res.status(201).json(item);
  } catch (e) { res.status(e.name === 'ValidationError' ? 400 : 500).json({ message: e.name === 'ValidationError' ? e.message : 'Could not create notification.' }); }
});
router.patch('/notifications/:id/read', async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ message: 'Invalid notification ID.' });
  try {
    const item = await Notification.findByIdAndUpdate(req.params.id, { read: true }, { new: true, runValidators: true });
    if (!item) return res.status(404).json({ message: 'Notification not found.' });
    await audit(req, 'MARK_READ', 'Notification', item._id, item.title);
    res.json(item);
  } catch { res.status(500).json({ message: 'Could not update notification.' }); }
});
router.patch('/notifications/read-all', async (req, res) => {
  try { const result = await Notification.updateMany({ read: false }, { $set: { read: true } }); await audit(req, 'MARK_ALL_READ', 'Notification', '', `${result.modifiedCount} notifications`); res.json({ modified: result.modifiedCount }); }
  catch { res.status(500).json({ message: 'Could not update notifications.' }); }
});

// Payroll records: one record per employee per month.
router.get('/payroll', async (req, res) => {
  try {
    const filter = {};
    if (req.query.month) filter.month = String(req.query.month);
    const data = await Payroll.find(filter).sort({ month: -1, createdAt: -1 }).populate('employee', 'name email department role salary').lean();
    res.json({ data });
  } catch { res.status(500).json({ message: 'Could not load payroll records.' }); }
});
router.post('/payroll', async (req, res) => {
  try {
    const { employee: employeeId, month, baseSalary, allowances = 0, deductions = 0, notes = '' } = req.body || {};
    if (!validId(employeeId)) return res.status(400).json({ message: 'Select a valid employee.' });
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(month || ''))) return res.status(400).json({ message: 'Month must use YYYY-MM format.' });
    const employee = await Employee.findById(employeeId).lean();
    if (!employee) return res.status(404).json({ message: 'Employee not found.' });
    const base = Number(baseSalary);
    const extra = Number(allowances);
    const less = Number(deductions);
    if (![base, extra, less].every(Number.isFinite) || base < 0 || extra < 0 || less < 0 || less > base + extra) return res.status(400).json({ message: 'Enter valid salary amounts; deductions cannot exceed gross salary.' });
    const item = await Payroll.create({ employee: employeeId, month, baseSalary: base, allowances: extra, deductions: less, netSalary: base + extra - less, notes, createdBy: req.admin.sub });
    await audit(req, 'CREATE', 'Payroll', item._id, `${employee.name} / ${month}`);
    await Notification.create({ title: 'Payroll record created', message: `Payroll for ${employee.name} (${month}) was recorded.`, type: 'payroll', relatedEmployee: employeeId, createdBy: req.admin.sub });
    res.status(201).json(item);
  } catch (e) {
    if (e.code === 11000) return res.status(409).json({ message: 'Payroll already exists for this employee and month.' });
    res.status(e.name === 'ValidationError' ? 400 : 500).json({ message: e.name === 'ValidationError' ? e.message : 'Could not create payroll record.' });
  }
});

// Attendance calendar records.
router.get('/attendance', async (req, res) => {
  try {
    const filter = {};
    if (req.query.date) filter.date = String(req.query.date);
    if (req.query.month && /^\d{4}-\d{2}$/.test(String(req.query.month))) filter.date = new RegExp(`^${String(req.query.month)}`);
    const data = await Attendance.find(filter).sort({ date: -1 }).populate('employee', 'name email department').lean();
    res.json({ data });
  } catch { res.status(500).json({ message: 'Could not load attendance.' }); }
});
router.post('/attendance', async (req, res) => {
  try {
    const { employee: employeeId, date, status, notes = '' } = req.body || {};
    if (!validId(employeeId) || !(await Employee.exists({ _id: employeeId }))) return res.status(400).json({ message: 'Select a valid employee.' });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || '')) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) return res.status(400).json({ message: 'Enter a valid date (YYYY-MM-DD).' });
    if (!['Present', 'Absent', 'Late', 'Half Day'].includes(status)) return res.status(400).json({ message: 'Invalid attendance status.' });
    const item = await Attendance.findOneAndUpdate({ employee: employeeId, date }, { $set: { status, notes, markedBy: req.admin.sub } }, { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true });
    await audit(req, 'UPSERT', 'Attendance', item._id, `${employeeId} / ${date} / ${status}`);
    res.status(200).json(item);
  } catch (e) { res.status(e.name === 'ValidationError' ? 400 : 500).json({ message: e.name === 'ValidationError' ? e.message : 'Could not save attendance.' }); }
});

// Holiday calendar.
router.get('/holidays', async (_req, res) => {
  try { res.json({ data: await Holiday.find().sort({ date: 1 }).lean() }); }
  catch { res.status(500).json({ message: 'Could not load holidays.' }); }
});
router.post('/holidays', async (req, res) => {
  try {
    const { name, date, description = '' } = req.body || {};
    if (!name?.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(String(date || '')) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) return res.status(400).json({ message: 'A holiday name and valid YYYY-MM-DD date are required.' });
    const item = await Holiday.create({ name, date, description, createdBy: req.admin.sub });
    await audit(req, 'CREATE', 'Holiday', item._id, `${name} / ${date}`);
    res.status(201).json(item);
  } catch (e) { if (e.code === 11000) return res.status(409).json({ message: 'A holiday with this name and date already exists.' }); res.status(e.name === 'ValidationError' ? 400 : 500).json({ message: e.name === 'ValidationError' ? e.message : 'Could not create holiday.' }); }
});
router.delete('/holidays/:id', async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ message: 'Invalid holiday ID.' });
  try { const item = await Holiday.findByIdAndDelete(req.params.id); if (!item) return res.status(404).json({ message: 'Holiday not found.' }); await audit(req, 'DELETE', 'Holiday', item._id, item.name); res.json({ message: 'Holiday deleted.' }); }
  catch { res.status(500).json({ message: 'Could not delete holiday.' }); }
});
// Leave Management
// All routes are protected by the existing admin JWT middleware.

// List leave requests
router.get('/leaves', async (req, res) => {
  try {
    const filter = {};

    if (req.query.status) {
      if (!['Pending', 'Approved', 'Rejected'].includes(req.query.status)) {
        return res.status(400).json({ message: 'Invalid leave status.' });
      }
      filter.status = req.query.status;
    }

    const data = await Leave.find(filter)
      .sort({ createdAt: -1 })
      .populate('employee', 'name email department role')
      .lean();

    res.json({ data });
  } catch (error) {
    console.error('Load leaves failed:', error.message);
    res.status(500).json({ message: 'Could not load leave requests.' });
  }
});

// Create a leave request
router.post('/leaves', async (req, res) => {
  try {
    const {
      employee: employeeId,
      leaveType,
      startDate,
      endDate,
      reason,
    } = req.body || {};

    if (!validId(employeeId)) {
      return res.status(400).json({ message: 'Select a valid employee.' });
    }

    const validDate = (value) => {
      if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return false;
      }

      const parsed = new Date(`${value}T00:00:00.000Z`);
      return !Number.isNaN(parsed.getTime()) &&
        parsed.toISOString().slice(0, 10) === value;
    };

    if (!validDate(startDate) || !validDate(endDate)) {
      return res.status(400).json({
        message: 'Enter valid start and end dates in YYYY-MM-DD format.',
      });
    }

    if (endDate < startDate) {
      return res.status(400).json({
        message: 'End date cannot be before the start date.',
      });
    }

    if (!['Casual', 'Sick', 'Earned', 'Other'].includes(leaveType)) {
      return res.status(400).json({ message: 'Invalid leave type.' });
    }

    if (typeof reason !== 'string' || !reason.trim() || reason.trim().length > 500) {
      return res.status(400).json({
        message: 'Reason is required and must be at most 500 characters.',
      });
    }

    const employee = await Employee.findById(employeeId).lean();

    if (!employee) {
      return res.status(404).json({ message: 'Employee not found.' });
    }

    const item = await Leave.create({
      employee: employeeId,
      leaveType,
      startDate,
      endDate,
      reason: reason.trim(),
      status: 'Pending',
    });

    await audit(
      req,
      'CREATE',
      'Leave',
      item._id,
      `${employee.name} / ${leaveType} / ${startDate} to ${endDate}`
    );

    try {
      await Notification.create({
        title: 'New leave request',
        message: `${employee.name} has a pending ${leaveType} leave request.`,
        type: 'leave',
        relatedEmployee: employeeId,
        createdBy: req.admin.sub,
      });
    } catch (notificationError) {
      console.error('Leave notification failed:', notificationError.message);
    }

    const populated = await Leave.findById(item._id)
      .populate('employee', 'name email department role')
      .lean();

    res.status(201).json({
      message: 'Leave request created successfully.',
      data: populated,
    });
  } catch (error) {
    console.error('Create leave failed:', error.message);
    res.status(error.name === 'ValidationError' ? 400 : 500).json({
      message: error.name === 'ValidationError'
        ? error.message
        : 'Could not create leave request.',
    });
  }
});

// Approve or reject a pending leave request
router.patch('/leaves/:id/review', async (req, res) => {
  if (!validId(req.params.id)) {
    return res.status(400).json({ message: 'Invalid leave request ID.' });
  }

  try {
    const { status, adminNote = '' } = req.body || {};

    if (!['Approved', 'Rejected'].includes(status)) {
      return res.status(400).json({
        message: 'Status must be Approved or Rejected.',
      });
    }

    if (typeof adminNote !== 'string' || adminNote.length > 500) {
      return res.status(400).json({
        message: 'Admin note must be at most 500 characters.',
      });
    }

    const item = await Leave.findById(req.params.id);

    if (!item) {
      return res.status(404).json({ message: 'Leave request not found.' });
    }

    if (item.status !== 'Pending') {
      return res.status(409).json({
        message: 'Only pending leave requests can be reviewed.',
      });
    }

    item.status = status;
    item.adminNote = adminNote.trim();
    item.reviewedBy = req.admin.sub;
    item.reviewedAt = new Date();

    await item.save();

    const employee = await Employee.findById(item.employee)
      .select('name')
      .lean();

    await audit(
      req,
      status.toUpperCase(),
      'Leave',
      item._id,
      `${employee?.name || 'Employee'} / ${status}`
    );

    try {
      await Notification.create({
        title: `Leave request ${status.toLowerCase()}`,
        message: `Your leave request has been ${status.toLowerCase()}.`,
        type: 'leave',
        relatedEmployee: item.employee,
        createdBy: req.admin.sub,
      });
    } catch (notificationError) {
      console.error('Leave notification failed:', notificationError.message);
    }

    const populated = await Leave.findById(item._id)
      .populate('employee', 'name email department role')
      .lean();

    res.json({
      message: `Leave request ${status.toLowerCase()} successfully.`,
      data: populated,
    });
  } catch (error) {
    console.error('Review leave failed:', error.message);
    res.status(error.name === 'ValidationError' ? 400 : 500).json({
      message: error.name === 'ValidationError'
        ? error.message
        : 'Could not review leave request.',
    });
  }
});

// Delete a pending leave request
router.delete('/leaves/:id', async (req, res) => {
  if (!validId(req.params.id)) {
    return res.status(400).json({ message: 'Invalid leave request ID.' });
  }

  try {
    const item = await Leave.findById(req.params.id);

    if (!item) {
      return res.status(404).json({ message: 'Leave request not found.' });
    }

    if (item.status !== 'Pending') {
      return res.status(409).json({
        message: 'Only pending leave requests can be deleted.',
      });
    }

    await item.deleteOne();

    await audit(req, 'DELETE', 'Leave', item._id, 'Pending leave request deleted.');

    res.json({ message: 'Pending leave request deleted successfully.' });
  } catch (error) {
    console.error('Delete leave failed:', error.message);
    res.status(500).json({ message: 'Could not delete leave request.' });
  }
});
// Employee profile view reuses the existing Employee collection/schema.
router.get('/profiles/:id', async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ message: 'Invalid employee ID.' });
  try { const employee = await Employee.findById(req.params.id).lean(); if (!employee) return res.status(404).json({ message: 'Employee not found.' }); res.json(employee); }
  catch { res.status(500).json({ message: 'Could not load employee profile.' }); }
});

router.get('/audit-logs', async (req, res) => {
  try {
    const limit = Math.min(200, Math.max(1, Number.parseInt(req.query.limit, 10) || 50));
    const data = await AuditLog.find().sort({ createdAt: -1 }).limit(limit).lean();
    res.json({ data });
  } catch { res.status(500).json({ message: 'Could not load audit logs.' }); }
});
module.exports = router;
