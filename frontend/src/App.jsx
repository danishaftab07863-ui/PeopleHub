import FeaturePanel from "./components/FeaturePanel";
import { useCallback, useEffect, useMemo, useState } from "react";
import "./App.css";

const API_BASE = (import.meta.env.VITE_API_URL || "http://localhost:5000/api").replace(/\/$/, "");
const EMPLOYEE_API = `${API_BASE}/employees`;
const emptyForm = { name: "", email: "", department: "", role: "", salary: "" };
const PAGE_SIZE = 8;

function money(amount) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(Number(amount) || 0);
}

function readToken() {
  try { return sessionStorage.getItem("employeehub_token") || ""; } catch { return ""; }
}

export default function App() {
  const [token, setToken] = useState(readToken);
  const [adminEmail, setAdminEmail] = useState("");
  const [loginForm, setLoginForm] = useState({ email: "", password: "" });
  const [loginLoading, setLoginLoading] = useState(false);
  const [employees, setEmployees] = useState([]);
  const [stats, setStats] = useState({ total: 0, payroll: 0, departments: 0, byDepartment: [] });
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState(null);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState("createdAt");
  const [order, setOrder] = useState("desc");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalResults, setTotalResults] = useState(0);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [selectedProfile, setSelectedProfile] = useState(null);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [allEmployees, setAllEmployees] = useState([]);
  const [darkMode, setDarkMode] = useState(() => {
    try { return localStorage.getItem("employeehub_theme") === "dark"; } catch { return false; }
  });

  const authHeaders = useCallback((extra = {}) => ({ ...extra, Authorization: `Bearer ${token}` }), [token]);

  const logout = useCallback((reason = "") => {
    try { sessionStorage.removeItem("employeehub_token"); } catch { /* Storage may be unavailable. */ }
    setToken("");
    setAdminEmail("");
    setEmployees([]);
    setStats({ total: 0, payroll: 0, departments: 0, byDepartment: [] });
    setAllEmployees([]);
    setForm(emptyForm);
    setEditingId(null);
    setMessage(reason);
    setError("");
  }, []);

  const loadEmployees = useCallback(async (options = {}) => {
    if (!token) return;
    const nextPage = options.page ?? page;
    const nextSearch = options.search ?? search;
    const nextSort = options.sortBy ?? sortBy;
    const nextOrder = options.order ?? order;
    setLoading(true);
    setError("");
    try {
      const url = new URL(EMPLOYEE_API);
      url.searchParams.set("page", String(nextPage));
      url.searchParams.set("limit", String(PAGE_SIZE));
      url.searchParams.set("search", nextSearch);
      url.searchParams.set("sortBy", nextSort);
      url.searchParams.set("order", nextOrder);
      const response = await fetch(url, { headers: authHeaders() });
      const data = await response.json();
      if (response.status === 401) { logout("Your session expired. Please log in again."); return; }
      if (!response.ok) throw new Error(data.message || "Employees load nahi hue.");
      setEmployees(data.data || []);
      setTotalPages(data.totalPages || 1);
      setTotalResults(data.total || 0);
      setPage(data.page || nextPage);
    } catch (err) {
      setError(err.message || "Backend se connection nahi hua.");
    } finally { setLoading(false); }
  }, [token, page, search, sortBy, order, authHeaders, logout]);

  const loadStats = useCallback(async () => {
    if (!token) return;
    try {
      const response = await fetch(`${EMPLOYEE_API}/stats`, { headers: authHeaders() });
      const data = await response.json();
      if (response.status === 401) { logout("Your session expired. Please log in again."); return; }
      if (response.ok) setStats(data);
    } catch { /* Keep the main directory usable if statistics are temporarily unavailable. */ }
  }, [token, authHeaders, logout]);

  const loadEmployeeOptions = useCallback(async () => {
    if (!token) return;
    try {
      const response = await fetch(`${EMPLOYEE_API}/options`, { headers: authHeaders() });
      const data = await response.json();
      if (response.status === 401) { logout("Your session expired. Please log in again."); return; }
      if (response.ok) setAllEmployees(data.data || []);
    } catch { /* Employee actions remain available even if options cannot be refreshed. */ }
  }, [token, authHeaders, logout]);

  useEffect(() => {
    document.documentElement.dataset.theme = darkMode ? "dark" : "light";
    try { localStorage.setItem("employeehub_theme", darkMode ? "dark" : "light"); } catch { /* Ignore unavailable storage. */ }
  }, [darkMode]);

  useEffect(() => {
    if (!token) return;
    let active = true;
    (async () => {
      try {
        const response = await fetch(`${API_BASE}/auth/me`, { headers: { Authorization: `Bearer ${token}` } });
        const data = await response.json();
        if (!active) return;
        if (!response.ok) { logout("Please log in to continue."); return; }
        setAdminEmail(data.user?.email || "Admin");
        await Promise.all([loadEmployees({ page: 1 }), loadStats(), loadEmployeeOptions()]);
      } catch {
        if (active) setError("Backend se connect nahi ho raha. Backend terminal check karo.");
      }
    })();
    return () => { active = false; };
  // Initial session validation is intentionally tied to the token only.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  async function handleLogin(event) {
    event.preventDefault(); setError(""); setMessage(""); setLoginLoading(true);
    try {
      const response = await fetch(`${API_BASE}/auth/login`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(loginForm),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Login failed.");
      try { sessionStorage.setItem("employeehub_token", data.token); } catch { /* Session can continue in memory. */ }
      setAdminEmail(data.user?.email || loginForm.email);
      setToken(data.token);
      setLoginForm({ email: "", password: "" });
    } catch (err) { setError(err.message || "Login failed."); }
    finally { setLoginLoading(false); }
  }

  function handleChange(event) { setForm((current) => ({ ...current, [event.target.name]: event.target.value })); }

  function editEmployee(employee) {
    setEditingId(employee._id);
    setForm({ name: employee.name, email: employee.email, department: employee.department, role: employee.role, salary: String(employee.salary) });
    setMessage(""); setError(""); window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function validateForm() {
    if (form.name.trim().length < 2) return "Name must contain at least 2 characters.";
    if (!/^[\p{L} .'-]+$/u.test(form.name.trim())) return "Name can contain letters, spaces, apostrophes, dots and hyphens only.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) return "Please enter a valid email address.";
    if (form.department.trim().length < 2) return "Please choose a department.";
    if (form.role.trim().length < 2) return "Job role must contain at least 2 characters.";
    if (form.salary === "" || !Number.isFinite(Number(form.salary)) || Number(form.salary) < 0 || Number(form.salary) > 1000000000) return "Salary must be a valid non-negative amount.";
    return "";
  }

  async function handleSubmit(event) {
    event.preventDefault(); setMessage(""); setError("");
    const validationMessage = validateForm();
    if (validationMessage) { setError(validationMessage); return; }
    try {
      const response = await fetch(editingId ? `${EMPLOYEE_API}/${editingId}` : EMPLOYEE_API, {
        method: editingId ? "PUT" : "POST", headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ name: form.name.trim(), email: form.email.trim().toLowerCase(), department: form.department.trim(), role: form.role.trim(), salary: Number(form.salary) }),
      });
      const data = await response.json();
      if (response.status === 401) { logout("Your session expired. Please log in again."); return; }
      if (!response.ok) throw new Error(data.message || "Employee save nahi hua.");
      setMessage(editingId ? "Employee updated successfully." : "Employee added successfully.");
      setForm(emptyForm); setEditingId(null); setPage(1);
      await Promise.all([loadEmployees({ page: 1 }), loadStats(), loadEmployeeOptions()]);
    } catch (err) { setError(err.message || "Employee save nahi hua."); }
  }

  async function deleteEmployee(employee) {
    if (!window.confirm(`Delete ${employee.name}? This cannot be undone.`)) return;
    setMessage(""); setError("");
    try {
      const response = await fetch(`${EMPLOYEE_API}/${employee._id}`, { method: "DELETE", headers: authHeaders() });
      const data = await response.json();
      if (response.status === 401) { logout("Your session expired. Please log in again."); return; }
      if (!response.ok) throw new Error(data.message || "Delete failed.");
      setMessage("Employee deleted successfully.");
      if (editingId === employee._id) { setEditingId(null); setForm(emptyForm); }
      const nextPage = employees.length === 1 && page > 1 ? page - 1 : page;
      setPage(nextPage);
      await Promise.all([loadEmployees({ page: nextPage }), loadStats(), loadEmployeeOptions()]);
    } catch (err) { setError(err.message || "Delete failed."); }
  }

  function openPrintDocument(title, bodyHtml) {
    const printWindow = window.open("", "_blank", "width=900,height=700");
    if (!printWindow) {
      setError("Pop-up blocked. Please allow pop-ups for this site and try again.");
      return;
    }
    printWindow.document.write(`<!doctype html><html><head><title>${title}</title><meta charset="utf-8"><style>
      body{font-family:Arial,sans-serif;color:#172033;padding:28px}h1{margin:0 0 6px}p{color:#536078}
      table{width:100%;border-collapse:collapse;margin-top:20px;font-size:12px}th,td{border:1px solid #d6dbe5;padding:9px;text-align:left;overflow-wrap:anywhere}
      th{background:#eef2f8}.profile-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:22px}
      .field{border:1px solid #d6dbe5;border-radius:8px;padding:12px}.label{font-size:11px;color:#64748b;text-transform:uppercase}.value{font-size:15px;font-weight:600;margin-top:5px}
      @media print{body{padding:0}button{display:none}}
    </style></head><body>${bodyHtml}<script>window.onload=()=>{window.focus();window.print()}</script></body></html>`);
    printWindow.document.close();
  }

  async function exportEmployeesPdf() {
    setExportingPdf(true);
    setError("");
    try {
      const url = new URL(EMPLOYEE_API);
      url.searchParams.set("page", "1");
      url.searchParams.set("limit", "100");
      url.searchParams.set("search", search);
      url.searchParams.set("sortBy", "name");
      url.searchParams.set("order", "asc");
      const response = await fetch(url, { headers: authHeaders() });
      const data = await response.json();
      if (response.status === 401) { logout("Your session expired. Please log in again."); return; }
      if (!response.ok) throw new Error(data.message || "PDF export failed.");
      const rows = (data.data || []).map((e) => `<tr><td>${escapeHtml(e.name)}</td><td>${escapeHtml(e.email)}</td><td>${escapeHtml(e.department)}</td><td>${escapeHtml(e.role)}</td><td>${money(e.salary)}</td><td>${e.createdAt ? new Date(e.createdAt).toLocaleDateString("en-IN") : "—"}</td></tr>`).join("");
      openPrintDocument("PeopleHub Employee Report", `<h1>PeopleHub — Employee Report</h1><p>Generated ${new Date().toLocaleString("en-IN")} · ${data.total || 0} matching employee(s)</p><table><thead><tr><th>Name</th><th>Email</th><th>Department</th><th>Role</th><th>Annual salary</th><th>Added on</th></tr></thead><tbody>${rows || '<tr><td colspan="6">No employees found.</td></tr>'}</tbody></table>`);
      setMessage("Print dialog opened. Choose “Save as PDF” to download the report.");
    } catch (err) { setError(err.message || "PDF export failed."); }
    finally { setExportingPdf(false); }
  }

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
  }

  function printEmployeeProfile(employee) {
    openPrintDocument(`Employee Profile - ${employee.name}`, `<h1>Employee Profile</h1><p>PeopleHub HR Management · Generated ${new Date().toLocaleString("en-IN")}</p><div class="profile-grid">
      <div class="field"><div class="label">Full name</div><div class="value">${escapeHtml(employee.name)}</div></div>
      <div class="field"><div class="label">Email</div><div class="value">${escapeHtml(employee.email)}</div></div>
      <div class="field"><div class="label">Department</div><div class="value">${escapeHtml(employee.department)}</div></div>
      <div class="field"><div class="label">Job role</div><div class="value">${escapeHtml(employee.role)}</div></div>
      <div class="field"><div class="label">Annual salary</div><div class="value">${money(employee.salary)}</div></div>
      <div class="field"><div class="label">Employee since</div><div class="value">${employee.createdAt ? new Date(employee.createdAt).toLocaleDateString("en-IN") : "Not available"}</div></div>
      <div class="field"><div class="label">Employee ID</div><div class="value">${escapeHtml(employee._id)}</div></div>
    </div>`);
  }

  async function exportCsv() {
    setExporting(true); setError("");
    try {
      const url = new URL(`${EMPLOYEE_API}/export/csv`);
      if (search) url.searchParams.set("search", search);
      const response = await fetch(url, { headers: authHeaders() });
      if (response.status === 401) { logout("Your session expired. Please log in again."); return; }
      if (!response.ok) { const data = await response.json(); throw new Error(data.message || "CSV export failed."); }
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a"); anchor.href = objectUrl; anchor.download = "employees.csv"; document.body.appendChild(anchor); anchor.click(); anchor.remove(); URL.revokeObjectURL(objectUrl);
      setMessage("CSV export downloaded.");
    } catch (err) { setError(err.message || "CSV export failed."); }
    finally { setExporting(false); }
  }

  function changeSort(field) {
    const nextOrder = sortBy === field && order === "asc" ? "desc" : "asc";
    setSortBy(field); setOrder(nextOrder); setPage(1);
    loadEmployees({ page: 1, sortBy: field, order: nextOrder });
  }

  const maxDepartmentCount = useMemo(() => Math.max(1, ...stats.byDepartment.map((item) => item.count)), [stats.byDepartment]);
  const maxDepartmentPayroll = useMemo(() => Math.max(1, ...stats.byDepartment.map((item) => item.payroll)), [stats.byDepartment]);

  if (!token) {
    return (
      <main className="login-shell">
        <section className="login-card">
          <div className="login-brand"><span className="logo"><span className="logo-mark">P</span></span><span className="brand-copy"><strong>PeopleHub</strong><small>Human Resources</small></span></div>
          <p className="eyebrow">ADMIN PORTAL</p>
          <h1>Welcome back</h1>
          <p className="muted">Sign in to manage your employee directory.</p>
          {message && <div className="notice success" role="status">{message}</div>}
          {error && <div className="notice error" role="alert">{error}</div>}
          
          <form onSubmit={handleLogin}>
            <label>Admin email<input type="email" autoComplete="username" value={loginForm.email} onChange={(event) => setLoginForm({ ...loginForm, email: event.target.value })} required maxLength={254} placeholder="admin@example.com" /></label>
            <label>Password<input type="password" autoComplete="current-password" value={loginForm.password} onChange={(event) => setLoginForm({ ...loginForm, password: event.target.value })} required maxLength={200} placeholder="Enter admin password" /></label>
            <button className="primary full" type="submit" disabled={loginLoading}>{loginLoading ? "Signing in…" : "Sign in securely"}</button>
          </form>
          <p className="login-help">Admin credentials are configured in <code>backend/.env</code>.</p>
        </section>
      </main>
    );
  }

  return (
    <main className="page">
      <header className="topbar">
        <a className="brand" href="#top" onClick={(event) => event.preventDefault()}><span className="logo"><span className="logo-mark">P</span></span><span className="brand-copy"><strong>PeopleHub</strong><small>Human Resources</small></span></a>
        <div className="top-actions"><span className="admin-pill"><span className="admin-avatar">{(adminEmail || "A").charAt(0).toUpperCase()}</span><span className="admin-copy"><small>Signed in as</small><strong>{adminEmail || "Admin"}</strong></span></span><button className="theme-button secondary" type="button" onClick={() => setDarkMode((current) => !current)} aria-label={darkMode ? "Switch to light mode" : "Switch to dark mode"}>{darkMode ? "☀" : "☾"}<span>{darkMode ? "Light" : "Dark"}</span></button><button className="secondary logout-button" type="button" onClick={() => logout("You have been logged out.")}>Log out</button></div>
      </header>

      <section className="hero" id="top">
        <div className="hero-copy"><p className="eyebrow">PEOPLE OPERATIONS / OVERVIEW</p><h1>Employee Management</h1><p>Manage your team, monitor workforce data, and keep people operations moving.</p></div>
        <div className="hero-meta"><span className="live-status"><span className="status-dot" />System operational</span><strong>{new Date().toLocaleDateString("en-IN", { weekday: "long", day: "2-digit", month: "short", year: "numeric" })}</strong><button className="secondary hero-action" type="button" onClick={() => { setEditingId(null); setForm(emptyForm); document.querySelector(".form-panel")?.scrollIntoView({ behavior: "smooth", block: "start" }); window.setTimeout(() => document.querySelector('#employee-form input[name="name"]')?.focus(), 350); }}>＋ Add employee</button></div>
      </section>

      <section className="stats" aria-label="Employee statistics">
        <article className="stat stat-employees"><div className="stat-icon" aria-hidden="true">◎</div><div><span>Total employees</span><strong>{stats.total}</strong><small>Across your organisation</small></div></article>
        <article className="stat stat-departments"><div className="stat-icon" aria-hidden="true">▦</div><div><span>Departments</span><strong>{stats.departments}</strong><small>With active employee records</small></div></article>
        <article className="stat stat-payroll"><div className="stat-icon" aria-hidden="true">₹</div><div><span>Total annual payroll</span><strong>{money(stats.payroll)}</strong><small>Combined listed salaries</small></div></article>
      </section>
      <FeaturePanel
        apiBase={API_BASE}
        token={token}
        employees={allEmployees.length ? allEmployees : employees}
      />

      <section className="analytics-grid">
        <article className="panel chart-panel"><div className="panel-heading"><div><p className="eyebrow">TEAM BREAKDOWN</p><h2>Employees by department</h2></div><span className="chart-icon">▥</span></div>
          {stats.byDepartment.length === 0 ? <p className="empty">Add employees to see department analytics.</p> : <div className="bar-chart">{stats.byDepartment.map((item) => <div className="bar-row" key={item._id}><div className="bar-label"><span>{item._id}</span><strong>{item.count}</strong></div><div className="bar-track"><div className="bar-fill" style={{ width: `${Math.max(4, item.count / maxDepartmentCount * 100)}%` }} /></div></div>)}</div>}
        </article>
        <article className="panel chart-panel"><div className="panel-heading"><div><p className="eyebrow">PAYROLL INSIGHTS</p><h2>Annual payroll by department</h2></div><span className="chart-icon">₹</span></div>
          {stats.byDepartment.length === 0 ? <p className="empty">Payroll insights will appear here.</p> : <div className="bar-chart">{stats.byDepartment.map((item) => <div className="bar-row" key={item._id}><div className="bar-label"><span>{item._id}</span><strong>{money(item.payroll)}</strong></div><div className="bar-track"><div className="bar-fill payroll-fill" style={{ width: `${Math.max(2, item.payroll / maxDepartmentPayroll * 100)}%` }} /></div></div>)}</div>}
        </article>
      </section>

      {message && <div className="notice success" role="status">{message}</div>}
      {error && <div className="notice error" role="alert">{error}</div>}

      <div className="layout">
        <section className="panel form-panel" id="employee-form"><p className="eyebrow">{editingId ? "EDIT RECORD" : "NEW RECORD"}</p><h2>{editingId ? "Update employee" : "Add employee"}</h2>
          <form onSubmit={handleSubmit}>
            <label>Full name<input name="name" value={form.name} onChange={handleChange} minLength={2} maxLength={80} required placeholder="Employee name" autoComplete="name" /></label>
            <label>Email<input type="email" name="email" value={form.email} onChange={handleChange} maxLength={254} required placeholder="employee@example.com" autoComplete="email" /></label>
            <label>Department<select name="department" value={form.department} onChange={handleChange} required><option value="">Select department</option><option>Engineering</option><option>Human Resources</option><option>Finance</option><option>Marketing</option><option>Sales</option><option>Operations</option><option>Design</option><option>Other</option></select></label>
            <label>Job role<input name="role" value={form.role} onChange={handleChange} minLength={2} maxLength={80} required placeholder="Job title" /></label>
            <label>Annual salary (₹)<input type="number" name="salary" value={form.salary} onChange={handleChange} min="0" max="1000000000" step="1" required placeholder="450000" /></label>
            <button className="primary full" type="submit">{editingId ? "Save changes" : "Add employee"}</button>
            {editingId && <button className="secondary full" type="button" onClick={() => { setEditingId(null); setForm(emptyForm); setError(""); }}>Cancel edit</button>}
          </form>
        </section>

        <section className="panel directory-panel"><div className="directory-heading"><div><p className="eyebrow">YOUR TEAM</p><h2>Employee directory</h2></div><span className="count">{totalResults} records</span></div>
          <form className="search" onSubmit={(event) => { event.preventDefault(); setSearch(searchInput.trim()); setPage(1); loadEmployees({ search: searchInput.trim(), page: 1 }); }}><input value={searchInput} onChange={(event) => setSearchInput(event.target.value)} placeholder="Search name, email, department…" aria-label="Search employees" maxLength={100} /><button className="primary" type="submit">Search</button><button className="secondary" type="button" onClick={() => { setSearchInput(""); setSearch(""); setPage(1); loadEmployees({ search: "", page: 1 }); }}>Clear</button></form>
          <div className="directory-tools"><span className="muted">Sort by clicking a column heading</span><button className="secondary export-button" type="button" onClick={exportCsv} disabled={exporting}>{exporting ? "Preparing CSV…" : "↓ Export CSV"}</button><button className="secondary export-button" type="button" onClick={exportEmployeesPdf} disabled={exportingPdf}>{exportingPdf ? "Preparing PDF…" : "▤ Export PDF"}</button></div>
          {loading ? <p className="empty">Loading employees…</p> : employees.length === 0 ? <p className="empty">No employees found. Add your first employee.</p> : <div className="table-scroll"><table><thead><tr><th><button className="sort-button" type="button" onClick={() => changeSort("name")}>Employee {sortBy === "name" ? (order === "asc" ? "↑" : "↓") : "↕"}</button></th><th><button className="sort-button" type="button" onClick={() => changeSort("department")}>Department {sortBy === "department" ? (order === "asc" ? "↑" : "↓") : "↕"}</button></th><th><button className="sort-button" type="button" onClick={() => changeSort("role")}>Role {sortBy === "role" ? (order === "asc" ? "↑" : "↓") : "↕"}</button></th><th><button className="sort-button" type="button" onClick={() => changeSort("salary")}>Salary {sortBy === "salary" ? (order === "asc" ? "↑" : "↓") : "↕"}</button></th><th>Actions</th></tr></thead><tbody>{employees.map((employee) => <tr key={employee._id}><td><strong>{employee.name}</strong><small>{employee.email}</small></td><td>{employee.department}</td><td>{employee.role}</td><td>{money(employee.salary)}</td><td><div className="actions"><button className="secondary" type="button" onClick={() => setSelectedProfile(employee)}>Profile</button><button className="secondary" type="button" onClick={() => editEmployee(employee)}>Edit</button><button className="danger" type="button" onClick={() => deleteEmployee(employee)}>Delete</button></div></td></tr>)}</tbody></table></div>}
          <div className="pagination"><span className="muted">{totalResults === 0 ? "0 results" : `Page ${page} of ${totalPages}`}</span><div className="pagination-actions"><button className="secondary" type="button" disabled={page <= 1 || loading} onClick={() => { const next = page - 1; setPage(next); loadEmployees({ page: next }); }}>← Previous</button><button className="secondary" type="button" disabled={page >= totalPages || loading} onClick={() => { const next = page + 1; setPage(next); loadEmployees({ page: next }); }}>Next →</button></div></div>
        </section>
      </div>
      {selectedProfile && (
        <div className="profile-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedProfile(null); }}>
          <section className="profile-modal panel" role="dialog" aria-modal="true" aria-labelledby="profile-title">
            <div className="profile-modal-heading"><div><p className="eyebrow">EMPLOYEE RECORD</p><h2 id="profile-title">{selectedProfile.name}</h2><p className="muted">{selectedProfile.role} · {selectedProfile.department}</p></div><button className="secondary" type="button" onClick={() => setSelectedProfile(null)} aria-label="Close profile">✕</button></div>
            <div className="profile-detail-grid">
              <div className="profile-detail"><span>Email address</span><strong>{selectedProfile.email}</strong></div>
              <div className="profile-detail"><span>Department</span><strong>{selectedProfile.department}</strong></div>
              <div className="profile-detail"><span>Job role</span><strong>{selectedProfile.role}</strong></div>
              <div className="profile-detail"><span>Annual salary</span><strong>{money(selectedProfile.salary)}</strong></div>
              <div className="profile-detail"><span>Joining / record date</span><strong>{selectedProfile.createdAt ? new Date(selectedProfile.createdAt).toLocaleDateString("en-IN") : "Not available"}</strong></div>
              <div className="profile-detail"><span>Employee ID</span><strong>{selectedProfile._id}</strong></div>
            </div>
            <div className="profile-modal-actions"><button className="primary" type="button" onClick={() => printEmployeeProfile(selectedProfile)}>Print / Save profile PDF</button><button className="secondary" type="button" onClick={() => { editEmployee(selectedProfile); setSelectedProfile(null); }}>Edit employee</button><button className="secondary" type="button" onClick={() => setSelectedProfile(null)}>Close</button></div>
          </section>
        </div>
      )}
      <footer>EmployeeHub · React, Express and MongoDB · Admin protected</footer>
    </main>
  );
}
