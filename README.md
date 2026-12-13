# EmployeeHub — Employee Management System

MERN-style employee directory with a React/Vite frontend, Express API, and MongoDB.

## Features

- Admin sign-in and sign-out; employee API endpoints require a valid admin token.
- Employee CRUD with server-side validation and duplicate-email handling.
- Search across name, email, department, and role.
- Server-side sorting and pagination.
- CSV export for the complete current search result (not just the visible page).
- Department headcount and payroll analytics.
- Light/dark theme toggle.
- Responsive UI and visible loading/error states.

## Setup

### 1. Backend environment

Open `backend/.env` and **keep your existing `MONGO_URI` value**. Add or update these variables:

```env
PORT=5000
FRONTEND_ORIGIN=http://localhost:5173
MONGO_URI=your_existing_mongodb_atlas_connection_string
ADMIN_EMAIL=admin@example.com
ADMIN_PASSWORD=replace_with_a_strong_unique_password
JWT_SECRET=paste_a_random_secret_of_at_least_32_characters_here
```

Generate a random JWT secret from PowerShell:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Copy the generated value into `JWT_SECRET`. Use a unique admin password. Never commit `.env` or share it in screenshots/ZIPs. The `.env.example` file contains placeholders only.

### 2. Install and start the backend

In PowerShell:

```powershell
cd "C:\path\to\employee-management-system\backend"
npm install
npm run dev
```

Expected startup logs include `MongoDB connected successfully!` and the API URL. If MongoDB does not connect, check the private `MONGO_URI` in your local `.env` and your Atlas network-access settings. Do not paste the URI into chat.

### 3. Install and start the frontend

Open a second PowerShell terminal:

```powershell
cd "C:\path\to\employee-management-system\frontend"
npm install
npm run dev
```

Open `http://localhost:5173` and sign in using the `ADMIN_EMAIL` and `ADMIN_PASSWORD` values configured in `backend/.env`.

### 4. Production build check

```powershell
cd "C:\path\to\employee-management-system\frontend"
npm run build
npm run lint
```

## API notes

- `POST /api/auth/login` — returns an 8-hour signed token.
- `GET /api/auth/me` — validates the current token.
- `/api/employees/*` — admin-authenticated endpoints.
- `GET /api/employees?page=1&limit=8&sortBy=name&order=asc&search=` — paginated directory.
- `GET /api/employees/stats` — dashboard statistics.
- `GET /api/employees/export/csv` — CSV export.

This is a starter project. For a public production deployment, use HTTPS, a managed secrets service, a persistent rate limiter, and a more complete security review before handling real employee data.


## Added PeopleHub features

- Employee profile modal from the employee directory, with profile print / Save as PDF.
- Employee report PDF export (uses the browser print dialog; choose **Save as PDF**).
- Monthly attendance dashboard with Present, Absent, Late, and Half Day totals.
- Attendance report PDF export (uses the browser print dialog; choose **Save as PDF**).
- Notification Center unread count and Mark all as read. The existing backend already creates notifications when a leave request is submitted and when it is approved or rejected.

### Run locally

1. Copy `backend/.env.example` to `backend/.env` and enter your own MongoDB URI, admin email/password, and a random JWT secret of at least 32 characters. Never commit or share `.env`.
2. In `backend`, run `npm install` then `npm run dev` (or the script shown in `backend/package.json`).
3. In `frontend`, run `npm install` then `npm run dev`.
4. Open the Vite URL printed in the terminal and sign in with the admin credentials you configured.

PDF export opens a print window. In the browser print destination, select **Save as PDF**.
