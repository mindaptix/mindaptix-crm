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
| GET | `/api/v1/admin/projects?q=ppcc` | Projects with status, team, tech stack, repos |
| PATCH | `/api/v1/admin/projects/:id` `{ "status": "COMPLETED", "techStack": ["Flutter"], "closeTasks": "ppcc" }` | Update a project; `closeTasks` also closes the team's open tasks matching that text |
