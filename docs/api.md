# Mindaptix CRM — App Developer API (v1)

This document describes the **REST APIs** intended for app/mobile developers.
All endpoints live under:

- Base path: `/api/v1`
- Auth: **session cookie** (`mindaptix_session`) created by `POST /api/v1/auth/login`
- Content-Type: `application/json`

> Note: This CRM is also a Next.js app with “server actions” used by the web dashboard. The routes documented here are the stable JSON API surface for external app clients.

## Authentication

### Login

`POST /api/v1/auth/login`

Request body:

```json
{ "email": "user@company.com", "password": "..." }
```

Response: `200`

```json
{
  "sessionId": "…",
  "expiresAt": "2026-11-25T12:34:56.000Z",
  "user": {
    "id": "…",
    "fullName": "…",
    "email": "…",
    "role": "EMPLOYEE",
    "managerId": "",
    "projectIds": [],
    "leadIds": []
  }
}
```

This response sets an HTTP-only cookie `mindaptix_session`. Your app must **persist cookies**.

Example (`curl`):

```bash
curl -i -c cookies.txt -X POST 'http://localhost:3000/api/v1/auth/login' \
  -H 'content-type: application/json' \
  --data '{"email":"user@company.com","password":"PASSWORD"}'
```

### Current session

`GET /api/v1/auth/me`

Returns `{ session: AuthenticatedSession | null }`.

```bash
curl -b cookies.txt 'http://localhost:3000/api/v1/auth/me'
```

### Logout

`POST /api/v1/auth/logout`

```bash
curl -b cookies.txt -X POST 'http://localhost:3000/api/v1/auth/logout'
```

## Tasks

### List tasks

`GET /api/v1/tasks`

Query params:

- `limit` (default 20, max 50)
- `status` (optional): `PENDING | IN_PROGRESS | COMPLETED | CLOSED | REJECTED | FAILED`
- `assignedUserId` (optional): only honored for `SUPER_ADMIN` / `MANAGER`

```bash
curl -b cookies.txt 'http://localhost:3000/api/v1/tasks?limit=20&status=IN_PROGRESS'
```

Response: `200`

```json
{ "tasks": [ { "id": "...", "title": "...", "status": "PENDING", "dueDate": "2026-11-25" } ] }
```

### Create task

`POST /api/v1/tasks`

Request body:

```json
{
  "title": "Prepare client proposal",
  "description": "Draft proposal and share PDF.",
  "assignedUserId": "USER_ID (required for admins; ignored for EMPLOYEE)",
  "dueDate": "YYYY-MM-DD",
  "dueTime": "HH:MM",
  "priority": "LOW|MEDIUM|HIGH",
  "labels": ["DEV","DESIGN"]
}
```

### Update my task status

`PATCH /api/v1/tasks/{taskId}/status`

Request body:

```json
{ "status": "PENDING|IN_PROGRESS|COMPLETED" }
```

### Add task comment

`POST /api/v1/tasks/{taskId}/comments`

Request body:

```json
{ "message": "Update: completed the first draft." }
```

## Attendance

### Check in

`POST /api/v1/attendance/check-in`

Request body:

```json
{ "workMode": "OFFICE|WFH|FIELD", "lat": 30.71, "lng": 76.69, "accuracy": 15 }
```

### Pending checkout tasks

`GET /api/v1/attendance/checkout-pending-tasks`

### Check out

`POST /api/v1/attendance/check-out`

Request body (optional):

```json
{ "lat": 30.71, "lng": 76.69, "accuracy": 15, "pendingTaskReason": "Blocked on dependency..." }
```

### Cancel checkout

`POST /api/v1/attendance/cancel-checkout`

## DSR (Daily Status Report)

### Submit DSR

`POST /api/v1/dsr`

Request body:

```json
{
  "workDate": "YYYY-MM-DD",
  "projectId": "",
  "summary": "Short title",
  "accomplishments": "What you did today...",
  "blockers": "",
  "nextPlan": "",
  "githubRepoUrls": ["https://github.com/org/repo"],
  "githubUsername": "githubUser",
  "githubBranch": "main"
}
```

> Attachments: this v1 JSON endpoint supports GitHub evidence. The web dashboard supports file uploads for screenshots; if you need mobile uploads, we can add a multipart upload API.

## Notifications

### List notifications

`GET /api/v1/notifications?limit=8`

### Mark as read

`POST /api/v1/notifications/read`

Request body:

```json
{ "ids": ["NOTIFICATION_ID_1", "NOTIFICATION_ID_2"] }
```

## Dashboard

### Employee dashboard overview

`GET /api/v1/dashboard`

Returns the same role-aware overview data used by the web dashboard, including
summary cards, active work, monthly insights, calendar items and notifications.

## Attendance history and corrections

### Monthly attendance history

`GET /api/v1/attendance/history?month=YYYY-MM`

Returns the authenticated user's attendance records and monthly totals for
marked, completed, late and half days, worked minutes and overtime minutes.

### List my attendance correction requests

`GET /api/v1/attendance/regularizations`

### Request an attendance correction

`POST /api/v1/attendance/regularizations`

```json
{
  "dateKey": "YYYY-MM-DD",
  "requestedCheckIn": "09:30",
  "requestedCheckOut": "18:30",
  "workMode": "OFFICE|WFH|FIELD",
  "reason": "Attendance was missed because..."
}
```

## My salary

`GET /api/v1/salary`

Employee-only. Returns the authenticated employee's current salary structure,
recent payslips, current projection and deduction history. It never accepts a
user ID, so one employee cannot request another employee's salary.

## My documents

### List my documents

`GET /api/v1/documents`

### Upload my document

`POST /api/v1/documents`

Content-Type: `multipart/form-data`

- `documentType`: one of the documented employee document types
- `file`: required, maximum 25 MB
- `note`: optional
- `expiryDate`: optional `YYYY-MM-DD`

### Delete my document

`DELETE /api/v1/documents/{documentId}`

The mobile document endpoints are employee-only and always operate on the
authenticated employee's records. Manager and administrator document
management remains available through the web dashboard.


## Admin API (Super Admin)

Auth: signed-in Super Admin session, or `Authorization: Bearer <token>` where the token's sha256 is
`CRM_API_TOKEN_SHA256` and `CRM_API_USER_EMAIL` is a SUPER_ADMIN account.

| Method | Path | What |
|---|---|---|
| GET | `/api/v1/admin/employees` | Active staff with open / overdue / awaiting-review task counts |
| GET | `/api/v1/admin/tasks?employee=gaurav&date=today&status=open&q=ppcc` | Tasks across all employees (status: `open` default, `all`, or a task status) |
| PATCH | `/api/v1/admin/tasks/:id` `{ "status": "CLOSED", "note": "..." }` | Close / reject / fail / reopen a task; notifies the employee |
| POST | `/api/v1/admin/voice-task` `{ "text": "Vishal ke liye ABC project par login page fix karne ka task, kal 6 baje tak" }` | Voice task (Super Admin, signed-in session): Kryvo reads the command and returns a `draft` (employee, project, title, description, due date/time, priority). Nothing is saved. |
| POST | `/api/v1/admin/voice-task` `{ "create": true, "employeeId", "projectId", "title", "description", "dueDate", "dueTime", "priority", "labels" }` | Creates the confirmed voice task (same rules and notification as `task.create`) and adds the employee to the project team |
| GET | `/api/v1/admin/projects?q=ppcc` | Projects with status, team, tech stack, repos |
| PATCH | `/api/v1/admin/projects/:id` `{ "status": "COMPLETED", "techStack": ["Flutter"], "closeTasks": "ppcc" }` | Update a project; `closeTasks` also closes the team's open tasks matching that text |


## Mobile app API: every module, every role

These endpoints give the mobile app the same features as the web dashboard. Reads and writes go
through the same server code as the web pages, so each role (Super Admin, Admin, Employee, Sales)
sees and can change exactly what it can on the web.

### Navigation

`GET /api/v1/navigation` → `{ role, roleLabel, items: [{ key, label }] }`, the signed-in role's
sidebar, same items and order as the web.

### Read a module

`GET /api/v1/modules/{module}` → `{ module, data }`. `403` when the role has no access.

| Module | Roles | Notes |
|---|---|---|
| `dashboard` | all | Role-aware overview cards, tasks, calendar, notifications |
| `overview` | Super Admin, Admin | Executive overview; `?date=YYYY-MM-DD` or `?month=YYYY-MM` |
| `portfolio`, `meetings`, `client-pitches` | Super Admin, Admin | One executive section each |
| `employees` | Super Admin, Admin, Sales | Directory, summary cards, sales workspace |
| `projects` | Super Admin, Admin, Employee | `mode: "manage"` for leadership, `mode: "employee"` for own projects |
| `clients` | Super Admin | Client accounts and linked clients |
| `attendance` | all | Today, team records, monthly rows, pending corrections |
| `ai-attendance` | Super Admin, Admin | Attendance plus live desk occupancy |
| `leaves` | Super Admin, Admin, Employee | Includes `balances`, `canApply`, `canReview` |
| `tasks` | all | Includes `canAssign`, `canManageLifecycle` |
| `daily-plan` | Employee | Today's plan |
| `dsr` | Super Admin, Admin, Employee | `mode: "employee"` or `mode: "review"` |
| `reports` | Super Admin, Admin | Monthly reports |
| `payroll` | Super Admin | Salary structures, payslips |
| `salary` | Employee | Own salary and projection |
| `earn-more` | Super Admin, Employee | Reward claims |
| `expenses` | Super Admin, Admin, Employee | |
| `payments` | Super Admin | Payments, finance entries |
| `assets` | Super Admin, Admin, Sales | |
| `regularize` | Super Admin, Employee | Attendance corrections |
| `documents` / `alldocs` | Employee, Sales / Super Admin, Admin | |
| `announcements`, `holidays`, `settings` | all | |

`GET /api/v1/details/employee/{id}` and `GET /api/v1/details/project/{id}` return the profile
pages (Super Admin and Admin).

### Write: actions

`POST /api/v1/actions/{action}` with a JSON body (or `multipart/form-data` for files). Field
names are the web form's field names. Booleans become checkbox values. Response `200
{ success: "message" }` or `400 { error: "message" }`.

| Action | Fields |
|---|---|
| `task.create` | `title, description, assignedUserId, dueDate, dueTime, priority` |
| `task.status` | `taskId, status, completionNote, proofUrls` |
| `task.comment` | `taskId, message` |
| `task.review` | `taskId, action (ACCEPT / REJECT)` |
| `task.close` / `task.delete` | `taskId` |
| `task.explain-delay` | `taskId, reason, newDate, newTime` |
| `leave.apply` | `leaveType, startDate, endDate, reason` |
| `leave.review` | `leaveId, status (APPROVED / REJECTED)` |
| `leave.delete` | `leaveId` |
| `attendance.manual` | `email, dateKey, checkInTime, checkOutTime, workMode` |
| `regularization.submit` | `dateKey, requestedCheckIn, requestedCheckOut, workMode, reason` |
| `regularization.review` | `requestId, action (APPROVED / REJECTED), reviewNote` |
| `regularization.delete` | `requestId` |
| `employee.create` | `fullName, email, phone, joiningDate, password, managerId, role, status` |
| `employee.update` | `userId` plus profile fields, `role, status, newPassword, confirmNewPassword` |
| `employee.delete` | `userId` |
| `project.create` / `project.update` | `(projectId), name, summary, status, priority, dueDate, clientName, clientBudget` |
| `project.assign` | `projectId, userId` |
| `project.delete` / `project.archive` / `project.restore` / `project.close-by-employee` | `projectId` |
| `expense.submit` | `title, category, amount, expenseDate, description` |
| `expense.review` | `expenseId, action, reviewNote` |
| `expense.mark-paid` | `expenseId, paidOn` |
| `payroll.set-structure` | `userId, basicSalary, hra, transportAllowance, medicalAllowance, otherAllowances, tds, providentFund, otherDeductions, effectiveFrom, note` |
| `payroll.generate-payslip` | `userId, monthKey, workingDays, note` |
| `payroll.mark-paid` | `payslipId, paidOn` |
| `payroll.add-deduction` | `userId, effectiveDate, reason, amount` |
| `reward.submit` | `type, title, details, proof (file)` |
| `reward.review` | `claimId, action, reviewNote` |
| `asset.add` / `asset.update` | `(assetId), name, brand, model, category, serialNumber, purchaseDate, purchasePrice, condition, notes` |
| `asset.assign` | `assetId, userId` |
| `asset.return` | `assetId, newStatus, fineAmount, fineNote` |
| `asset.delete` | `assetId` |
| `announcement.create` | `title, body, type, isPinned, expiresAt` |
| `announcement.pin` / `announcement.delete` | `announcementId` |
| `holiday.add` | `name, date, type, description` |
| `holiday.delete` | `holidayId` |
| `document.upload` / `document.delete` | multipart file / `documentId` |
| `client.*`, `client-account.*`, `meeting.create`, `lead.*`, `payment.*`, `finance.*` | Same fields as the web forms |
| `payment.mark-skydo-paid` | `invoiceNo`, `receivedInr` (₹ that reached the bank for this payment), `paidDate` (YYYY-MM-DD, default today). Super Admin only |
| `settings.company` | Company and office settings (Super Admin, Admin) |
| `account.profile` | `fullName, email, phone, designation, department, dateOfBirth, address, emergencyContact` |
| `account.password` | `currentPassword, newPassword, confirmPassword` |
| `account.bank` | `bankName, bankAccountNumber, bankIfscCode, panNumber` |
| `account.photo` | multipart `profilePhoto` |

### Push notifications

`POST /api/v1/devices` `{ "token": "<FCM token>", "platform": "android|ios", "appVersion": "1.0.0" }`
registers the phone for the signed-in user. `DELETE /api/v1/devices` with the same body removes it
(the app calls this on logout). Every new CRM notification is pushed to the user's phones, and the
`/api/cron/task-deadline-reminders` job (see `docs/cron-jobs.md`) pushes deadline reminders.
