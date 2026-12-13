
import { useCallback, useEffect, useState } from "react";

const today = () => new Date().toISOString().slice(0, 10);
const currentMonth = () => today().slice(0, 7);

export default function FeaturePanel({ apiBase, token, employees = [] }) {
    const [tab, setTab] = useState("attendance");
    const [attendance, setAttendance] = useState([]);
    const [attendanceMonthData, setAttendanceMonthData] = useState([]);
    const [payroll, setPayroll] = useState([]);
    const [notifications, setNotifications] = useState([]);
    const [holidays, setHolidays] = useState([]);
    const [auditLogs, setAuditLogs] = useState([]);
    // Leave Management states
    const [leaves, setLeaves] = useState([]);
    const [leaveType, setLeaveType] = useState("Casual");
    const [leaveStartDate, setLeaveStartDate] = useState(today());
    const [leaveEndDate, setLeaveEndDate] = useState(today());
    const [leaveReason, setLeaveReason] = useState("");
    const [leaveFilter, setLeaveFilter] = useState("All");
    const [date, setDate] = useState(today());
    const [month, setMonth] = useState(currentMonth());
    const [employee, setEmployee] = useState("");
    const [status, setStatus] = useState("Present");
    const [notes, setNotes] = useState("");
    const [baseSalary, setBaseSalary] = useState("");
    const [allowances, setAllowances] = useState("0");
    const [deductions, setDeductions] = useState("0");
    const [holidayName, setHolidayName] = useState("");
    const [holidayDate, setHolidayDate] = useState(today());
    const [holidayDescription, setHolidayDescription] = useState("");
    const [noticeTitle, setNoticeTitle] = useState("");
    const [noticeMessage, setNoticeMessage] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");

    const request = useCallback(async (path, options = {}) => {
        const response = await fetch(`${apiBase}/features${path}`, {
            ...options,
            headers: {
                Authorization: `Bearer ${token}`,
                ...(options.body ? { "Content-Type": "application/json" } : {}),
                ...options.headers,
            },
        });

        const data = await response.json().catch(() => ({}));

        if (response.status === 401) {
            throw new Error("Session expired or authentication failed. Please log in again.");
        }
        if (!response.ok) {
            throw new Error(data.message || `Request failed (${response.status}).`);
        }
        return data;
    }, [apiBase, token]);

    const loadData = useCallback(async () => {
        const results = await Promise.allSettled([
            request(`/attendance?date=${date}`),
            request(`/attendance?month=${month}`),
            request(`/payroll?month=${month}`),
            request("/notifications"),
            request("/holidays"),
            request("/audit-logs?limit=50"),
            request("/leaves"),
        ]);

        const setters = [
            setAttendance,
            setAttendanceMonthData,
            setPayroll,
            setNotifications,
            setHolidays,
            setAuditLogs,
            setLeaves,
        ];

        const errors = [];

        results.forEach((result, index) => {
            if (result.status === "fulfilled") {
                const data = result.value;
                setters[index](data.data || []);
            } else {
                errors.push(result.reason?.message || "Unable to load feature data.");
            }
        });

        if (errors.length) setError(errors.join(" "));
    }, [request, date, month]);

    useEffect(() => {
        // Initial feature data is loaded from an external API; linting treats
        // loadData's internal state updates as synchronous effect updates.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        if (token) loadData();
    }, [token, loadData]);
    const refreshAttendance = useCallback(async () => {
        setError("");
        setMessage("");

        try {
            const [dailyResult, monthlyResult] = await Promise.all([
                request(`/attendance?date=${date}`),
                request(`/attendance?month=${month}`)
            ]);

            setAttendance(dailyResult.data || []);
            setAttendanceMonthData(monthlyResult.data || []);
            setMessage("Attendance refreshed successfully.");
        } catch (err) {
            setError(err.message || "Could not refresh attendance.");
        }
    }, [request, date, month]);

    const refreshLeaves = useCallback(async () => {
        setError("");
        setMessage("");

        try {
            const result = await request("/leaves");
            setLeaves(result.data || []);
            setMessage("Leave requests refreshed successfully.");
        } catch (err) {
            setError(err.message || "Could not refresh leave requests.");
        }
    }, [request]);

    async function perform(action, successMessage) {
        setBusy(true);
        setError("");
        setMessage("");

        try {
            await action();
            setMessage(successMessage);
            await loadData();
        } catch (err) {
            setError(err.message || "Something went wrong.");
        } finally {
            setBusy(false);
        }
    }

    function escapeHtml(value) {
        return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
    }

    function exportAttendancePdf() {
        const counts = ["Present", "Absent", "Late", "Half Day"].map((label) => ({
            label,
            count: attendanceMonthData.filter((item) => item.status === label).length,
        }));
        const rows = attendanceMonthData.map((item) => `<tr><td>${escapeHtml(item.employee?.name || "Employee")}</td><td>${escapeHtml(item.employee?.department || "—")}</td><td>${escapeHtml(item.date)}</td><td>${escapeHtml(item.status)}</td><td>${escapeHtml(item.notes || "—")}</td></tr>`).join("");
        const popup = window.open("", "_blank", "width=900,height=700");
        if (!popup) {
            setError("Pop-up blocked. Allow pop-ups for this site to export the PDF report.");
            return;
        }
        popup.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Attendance Report ${month}</title><style>body{font-family:Arial,sans-serif;padding:28px;color:#172033}h1{margin-bottom:4px}p{color:#596579}.summary{display:flex;gap:12px;flex-wrap:wrap;margin:18px 0}.card{border:1px solid #d7deea;border-radius:8px;padding:12px;min-width:100px}.card b{display:block;font-size:22px;margin-top:5px}table{border-collapse:collapse;width:100%;font-size:12px}th,td{border:1px solid #d7deea;padding:8px;text-align:left}th{background:#eef2f8}@media print{body{padding:0}}</style></head><body><h1>PeopleHub — Attendance Report</h1><p>Month: ${escapeHtml(month)} · Generated ${new Date().toLocaleString("en-IN")}</p><div class="summary">${counts.map((item) => `<div class="card">${item.label}<b>${item.count}</b></div>`).join("")}</div><table><thead><tr><th>Employee</th><th>Department</th><th>Date</th><th>Status</th><th>Notes</th></tr></thead><tbody>${rows || '<tr><td colspan="5">No attendance records for this month.</td></tr>'}</tbody></table><script>window.onload=()=>{window.focus();window.print()}</script></body></html>`);
        popup.document.close();
        setMessage("Attendance report opened. Choose “Save as PDF” in the print dialog.");
    }

    function markAttendance(event) {
        event.preventDefault();

        if (!employee) {
            setError("Please select an employee.");
            return;
        }

        return perform(async () => {
            await request("/attendance", {
                method: "POST",
                body: JSON.stringify({ employee, date, status, notes }),
            });
            setNotes("");
        }, "Attendance saved successfully.");
    }

    function createPayroll(event) {
        event.preventDefault();

        if (!employee || baseSalary === "") {
            setError("Select an employee and enter the base salary.");
            return;
        }

        return perform(async () => {
            await request("/payroll", {
                method: "POST",
                body: JSON.stringify({
                    employee,
                    month,
                    baseSalary: Number(baseSalary),
                    allowances: Number(allowances),
                    deductions: Number(deductions),
                    notes,
                }),
            });
            setBaseSalary("");
            setAllowances("0");
            setDeductions("0");
            setNotes("");
        }, "Payroll record created.");
    }

    function createHoliday(event) {
        event.preventDefault();

        return perform(async () => {
            await request("/holidays", {
                method: "POST",
                body: JSON.stringify({
                    name: holidayName,
                    date: holidayDate,
                    description: holidayDescription,
                }),
            });
            setHolidayName("");
            setHolidayDescription("");
        }, "Holiday added successfully.");
    }

    function createNotification(event) {
        event.preventDefault();

        return perform(async () => {
            await request("/notifications", {
                method: "POST",
                body: JSON.stringify({
                    title: noticeTitle,
                    message: noticeMessage,
                    type: "info",
                }),
            });
            setNoticeTitle("");
            setNoticeMessage("");
        }, "Notification created.");
    }

    function markRead(id) {
        return perform(
            () => request(`/notifications/${id}/read`, { method: "PATCH" }),
            "Notification marked as read."
        );
    }

    function deleteHoliday(id) {
        if (!window.confirm("Delete this holiday?")) return;

        return perform(
            () => request(`/holidays/${id}`, { method: "DELETE" }),
            "Holiday deleted."
        );
    }

    function createLeave(event) {
        event.preventDefault();

        if (!employee) {
            setError("Please select an employee.");
            return;
        }

        if (!leaveReason.trim()) {
            setError("Please enter a leave reason.");
            return;
        }

        if (leaveEndDate < leaveStartDate) {
            setError("End date cannot be before start date.");
            return;
        }

        return perform(async () => {
            await request("/leaves", {
                method: "POST",
                body: JSON.stringify({
                    employee,
                    leaveType,
                    startDate: leaveStartDate,
                    endDate: leaveEndDate,
                    reason: leaveReason.trim(),
                }),
            });

            setLeaveReason("");
            setLeaveStartDate(today());
            setLeaveEndDate(today());
        }, "Leave request created successfully.");
    }

    function reviewLeave(id, status) {
        const note = window.prompt("Enter an optional admin note:", "");

        if (note === null) return;

        return perform(
            () => request(`/leaves/${id}/review`, {
                method: "PATCH",
                body: JSON.stringify({
                    status,
                    adminNote: note,
                }),
            }),
            `Leave request ${status.toLowerCase()} successfully.`
        );
    }

    function deleteLeave(id) {
        if (!window.confirm("Delete this pending leave request?")) {
            return;
        }

        return perform(
            () => request(`/leaves/${id}`, {
                method: "DELETE",
            }),
            "Leave request deleted successfully."
        );
    }

    const tabs = [
        ["attendance", "Attendance"],
        ["payroll", "Payroll"],
        ["leaves", "Leave Management"],
        ["notifications", "Notifications"],
        ["holidays", "Holidays"],
        ["audit", "Audit Logs"],
    ];

    return (
        <section className="panel feature-panel">
            <p className="eyebrow">PEOPLE OPERATIONS</p>
            <h2>HR Management</h2>

            <nav className="feature-tabs" aria-label="HR features">
                {tabs.map(([id, label]) => (
                    <button
                        key={id}
                        type="button"
                        className={tab === id ? "primary" : "secondary"}
                        onClick={() => setTab(id)}
                    >
                        {label}
                    </button>
                ))}
            </nav>

            {error && <p className="notice error" role="alert">{error}</p>}
            {message && <p className="notice success" role="status">{message}</p>}

            {tab === "attendance" && (
                <>
                    <div className="attendance-dashboard-heading">
                        <div><p className="eyebrow">MONTHLY SUMMARY</p><h3>Attendance Dashboard</h3><p className="muted">Status totals for {month}. Each record represents one employee on one date.</p></div>
                        <button className="secondary" type="button" onClick={exportAttendancePdf}>▤ Export Attendance PDF</button>
                    </div>
                    <div className="attendance-summary-grid">
                        {[
                            ["Present", "attendance-present"],
                            ["Absent", "attendance-absent"],
                            ["Late", "attendance-late"],
                            ["Half Day", "attendance-halfday"],
                        ].map(([label, className]) => (
                            <article className={`attendance-summary-card ${className}`} key={label}>
                                <span>{label}</span>
                                <strong>{attendanceMonthData.filter((item) => item.status === label).length}</strong>
                                <small>records this month</small>
                            </article>
                        ))}
                    </div>
                    <h3>Mark attendance</h3>
                    <form className="feature-form" onSubmit={markAttendance}>
                        <label>Employee
                            <select value={employee} onChange={e => setEmployee(e.target.value)} required>
                                <option value="">Select employee</option>
                                {employees.map(e => (
                                    <option key={e._id} value={e._id}>{e.name}</option>
                                ))}
                            </select>
                        </label>
                        <label>Date
                            <input type="date" value={date} onChange={e => setDate(e.target.value)} required />
                        </label>
                        <label>Status
                            <select value={status} onChange={e => setStatus(e.target.value)}>
                                {["Present", "Absent", "Late", "Half Day"].map(s => (
                                    <option key={s}>{s}</option>
                                ))}
                            </select>
                        </label>
                        <label>Notes
                            <input value={notes} onChange={e => setNotes(e.target.value)} maxLength={300} />
                        </label>
                        <button className="primary" disabled={busy}>Save attendance</button>
                    </form>
                    <button
                        className="secondary"
                        type="button"
                        onClick={() => void refreshAttendance()}
                    >
                        Refresh attendance
                    </button>
                    <div className="table-scroll">
                        <table>
                            <thead><tr><th>Employee</th><th>Date</th><th>Status</th><th>Notes</th></tr></thead>
                            <tbody>
                                {attendance.map(a => (
                                    <tr key={a._id}>
                                        <td>{a.employee?.name || "Employee"}</td>
                                        <td>{a.date}</td>
                                        <td>{a.status}</td>
                                        <td>{a.notes || "—"}</td>
                                    </tr>
                                ))}
                                {!attendance.length && <tr><td colSpan="4">No attendance records for this date.</td></tr>}
                            </tbody>
                        </table>
                    </div>
                </>
            )}

            {tab === "leaves" && (
                <>
                    <h3>Create leave request</h3>

                    <form
                        className="feature-form"
                        onSubmit={createLeave}
                    >
                        <label>
                            Employee
                            <select
                                value={employee}
                                onChange={e => setEmployee(e.target.value)}
                                required
                            >
                                <option value="">Select employee</option>
                                {employees.map(e => (
                                    <option key={e._id} value={e._id}>
                                        {e.name}
                                    </option>
                                ))}
                            </select>
                        </label>

                        <label>
                            Leave type
                            <select
                                value={leaveType}
                                onChange={e => setLeaveType(e.target.value)}
                            >
                                {["Casual", "Sick", "Earned", "Other"].map(type => (
                                    <option key={type} value={type}>
                                        {type}
                                    </option>
                                ))}
                            </select>
                        </label>

                        <label>
                            Start date
                            <input
                                type="date"
                                value={leaveStartDate}
                                onChange={e => setLeaveStartDate(e.target.value)}
                                required
                            />
                        </label>

                        <label>
                            End date
                            <input
                                type="date"
                                min={leaveStartDate}
                                value={leaveEndDate}
                                onChange={e => setLeaveEndDate(e.target.value)}
                                required
                            />
                        </label>

                        <label>
                            Reason
                            <textarea
                                value={leaveReason}
                                onChange={e => setLeaveReason(e.target.value)}
                                maxLength={500}
                                required
                            />
                        </label>

                        <button className="primary" disabled={busy}>
                            Submit leave request
                        </button>
                    </form>

                    <h3>Leave requests</h3>

                    <label>
                        Filter status
                        <select
                            value={leaveFilter}
                            onChange={e => setLeaveFilter(e.target.value)}
                        >
                            {["All", "Pending", "Approved", "Rejected"].map(s => (
                                <option key={s} value={s}>{s}</option>
                            ))}
                        </select>
                    </label>

                    <div className="table-scroll">
                        <table>
                            <thead>
                                <tr>
                                    <th>Employee</th>
                                    <th>Type</th>
                                    <th>Dates</th>
                                    <th>Reason</th>
                                    <th>Status</th>
                                    <th>Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {leaves
                                    .filter(l => leaveFilter === "All" || l.status === leaveFilter)
                                    .map(l => (
                                        <tr key={l._id}>
                                            <td>{l.employee?.name || "Employee"}</td>
                                            <td>{l.leaveType}</td>
                                            <td>
                                                {String(l.startDate).slice(0, 10)}
                                                {" – "}
                                                {String(l.endDate).slice(0, 10)}
                                            </td>
                                            <td>{l.reason}</td>
                                            <td>
                                                <span
                                                    className={`status-badge status-${String(
                                                        l.status || "Pending"
                                                    ).toLowerCase()}`}
                                                >
                                                    <span className="status-badge-dot"></span>
                                                    {l.status || "Pending"}
                                                </span>
                                            </td>
                                            <td>
                                                {l.status === "Pending" && (
                                                    <>
                                                        <button
                                                            type="button"
                                                            className="primary leave-action-btm"
                                                            disabled={busy}
                                                            onClick={() => reviewLeave(l._id, "Approved")}
                                                        >
                                                            Approve
                                                        </button>
                                                        {" "}
                                                        <button
                                                            type="button"
                                                            className="danger leave-action-btn"
                                                            disabled={busy}
                                                            onClick={() => reviewLeave(l._id, "Rejected")}
                                                        >
                                                            Reject
                                                        </button>
                                                        {" "}
                                                        <button
                                                            type="button"
                                                            className="secondary leave-action-btn"
                                                            disabled={busy}
                                                            onClick={() => deleteLeave(l._id)}
                                                        >
                                                            Delete
                                                        </button>
                                                    </>
                                                )}
                                            </td>
                                        </tr>
                                    ))}

                                {!leaves.some(l => leaveFilter === "All" || l.status === leaveFilter) && (
                                    <tr>
                                        <td colSpan="6">No leave requests found.</td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>


                    <button
                        type="button"
                        className="secondary"
                        onClick={() => void refreshLeaves()}
                    >
                        Refresh leave requests
                    </button>

                </>
            )}


            {tab === "payroll" && (
                <>
                    <h3>Create monthly payroll</h3>
                    <form className="feature-form" onSubmit={createPayroll}>
                        <label>Employee
                            <select value={employee} onChange={e => setEmployee(e.target.value)} required>
                                <option value="">Select employee</option>
                                {employees.map(e => (
                                    <option key={e._id} value={e._id}>{e.name}</option>
                                ))}
                            </select>
                        </label>
                        <label>Month
                            <input type="month" value={month} onChange={e => setMonth(e.target.value)} required />
                        </label>
                        <label>Base salary (₹)
                            <input type="number" min="0" step="0.01" value={baseSalary} onChange={e => setBaseSalary(e.target.value)} required />
                        </label>
                        <label>Allowances (₹)
                            <input type="number" min="0" step="0.01" value={allowances} onChange={e => setAllowances(e.target.value)} required />
                        </label>
                        <label>Deductions (₹)
                            <input type="number" min="0" step="0.01" value={deductions} onChange={e => setDeductions(e.target.value)} required />
                        </label>
                        <label>Notes
                            <input value={notes} onChange={e => setNotes(e.target.value)} maxLength={300} />
                        </label>
                        <button className="primary" disabled={busy}>Save payroll</button>
                    </form>
                    <div className="table-scroll">
                        <table>
                            <thead><tr><th>Employee</th><th>Month</th><th>Base</th><th>Net salary</th></tr></thead>
                            <tbody>
                                {payroll.map(p => (
                                    <tr key={p._id}>
                                        <td>{p.employee?.name || "Employee"}</td>
                                        <td>{p.month}</td>
                                        <td>₹{Number(p.baseSalary || 0).toLocaleString("en-IN")}</td>
                                        <td>₹{Number(p.netSalary || 0).toLocaleString("en-IN")}</td>
                                    </tr>
                                ))}
                                {!payroll.length && <tr><td colSpan="4">No payroll records for this month.</td></tr>}
                            </tbody>
                        </table>
                    </div>
                </>
            )}

            {tab === "notifications" && (
                <>
                    <div className="attendance-dashboard-heading">
                        <div><p className="eyebrow">UPDATES & ACTIVITY</p><h3>Notification Center</h3><p className="muted">{notifications.filter(n => !n.read).length} unread notification(s)</p></div>
                        <button className="secondary" type="button" disabled={busy || !notifications.some(n => !n.read)} onClick={() => perform(() => request("/notifications/read-all", { method: "PATCH" }), "All notifications marked as read.")}>Mark all as read</button>
                    </div>
                    <h3>Create notification</h3>
                    <form className="feature-form" onSubmit={createNotification}>
                        <label>Title
                            <input value={noticeTitle} onChange={e => setNoticeTitle(e.target.value)} maxLength={120} required />
                        </label>
                        <label>Message
                            <input value={noticeMessage} onChange={e => setNoticeMessage(e.target.value)} maxLength={500} required />
                        </label>
                        <button className="primary" disabled={busy}>Create notification</button>
                    </form>
                    <ul className="feature-list">
                        {notifications.map(n => (
                            <li key={n._id}>
                                <strong>{n.title}</strong>
                                <p>{n.message}</p>
                                <small>{n.read ? "Read" : "Unread"}</small>
                                {!n.read && (
                                    <button className="secondary" disabled={busy} onClick={() => markRead(n._id)}>
                                        Mark read
                                    </button>
                                )}
                            </li>
                        ))}
                        {!notifications.length && <li>No notifications yet.</li>}
                    </ul>
                </>
            )}

            {tab === "holidays" && (
                <>
                    <h3>Add holiday</h3>
                    <form className="feature-form" onSubmit={createHoliday}>
                        <label>Holiday name
                            <input value={holidayName} onChange={e => setHolidayName(e.target.value)} maxLength={120} required />
                        </label>
                        <label>Date
                            <input type="date" value={holidayDate} onChange={e => setHolidayDate(e.target.value)} required />
                        </label>
                        <label>Description
                            <input value={holidayDescription} onChange={e => setHolidayDescription(e.target.value)} maxLength={300} />
                        </label>
                        <button className="primary" disabled={busy}>Add holiday</button>
                    </form>
                    <ul className="feature-list">
                        {holidays.map(h => (
                            <li key={h._id}>
                                <strong>{h.name}</strong>
                                <p>{h.date}</p>
                                <small>{h.description}</small>
                                <button className="danger" disabled={busy} onClick={() => deleteHoliday(h._id)}>
                                    Delete
                                </button>
                            </li>
                        ))}
                        {!holidays.length && <li>No holidays added yet.</li>}
                    </ul>
                </>
            )}

            {tab === "audit" && (
                <>
                    <h3>Recent admin activity</h3>
                    <button
                        className="secondary"
                        type="button"
                        onClick={() => {
                            setError("");
                            setMessage("");
                            void loadData();
                        }}
                    >
                        Refresh logs
                    </button>
                    <div className="table-scroll">
                        <table>
                            <thead><tr><th>Action</th><th>Entity</th><th>Details</th><th>Date</th></tr></thead>
                            <tbody>
                                {auditLogs.map(log => (
                                    <tr key={log._id}>
                                        <td>{log.action}</td>
                                        <td>{log.entityType}</td>
                                        <td>{log.details}</td>
                                        <td>{log.createdAt ? new Date(log.createdAt).toLocaleString() : "—"}</td>
                                    </tr>
                                ))}
                                {!auditLogs.length && <tr><td colSpan="4">No audit logs available.</td></tr>}
                            </tbody>
                        </table>
                    </div>
                </>
            )}
        </section>
    );
}
