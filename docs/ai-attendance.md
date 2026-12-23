# AI Attendance integration

The CRM tab is `/dashboard/ai-attendance`, available to Super Admin and Manager. It uses the existing MongoDB attendance records and session/role checks. Employee attendance and payroll behavior are unchanged.

## Anonymous occupancy

Configure `AI_ATTENDANCE_INGEST_TOKEN` on the CRM server with a generated random secret of at least 32 characters. Keep it only on the server and trusted camera service; never use a `NEXT_PUBLIC_` variable. This implementation supports one office/camera aggregate.

The trusted detector sends `POST /api/v1/ai/occupancy` over HTTPS with `Authorization: Bearer <token>` and JSON:

```json
{"personCount":3,"occupiedDesks":1,"totalDesks":1,"capturedAt":"2026-12-11T11:30:00Z","desks":[{"deskId":"desk-1","occupied":true}]}
```

Send observations every 5 seconds. capturedAt must be within 15 seconds of receipt (at most 5 seconds ahead). No frames, identities or employee IDs are stored by this endpoint. Counts are integers from 0 to 1000; occupied desks cannot exceed people or total desks. Server receipt time is authoritative. MongoDB TTL removes records after 30 days (asynchronously). Ensure the TTL index is created when production disables automatic index creation.

`GET /api/v1/ai/occupancy` requires an existing Super Admin/Manager session and returns `connected`, counts and `updatedAt`. Reports older than 120 seconds are offline; the UI polls every 15 seconds. Failed refreshes also mark the view offline. An unset/short ingestion token returns 503; an incorrect token returns 401.

## Camera and automatic breaks

The CP Plus ezyKam QR login, WebRTC camera worker, local YOLO person detector, authorized preview, desk zone configuration, consent-based office QR enrollment, automatic break events, review queue and daily JSON/CSV report are implemented. See [worker setup and API guide](../services/ai-attendance/README.md).

AI records a break after 90 seconds continuously away and ends it after 15 seconds continuously back at the desk. Initial empty desks never imply absence. Camera gaps or uncertain detections require review; an open break stops counting towards the 1 hour limit until it is reviewed. Desk identity is assigned by Super Admin and explicitly confirmed by the authenticated employee, never inferred from a face. Occupancy cannot prove who sits at a desk. Raw attendance and payroll remain unchanged. NFC, cross-camera tracking and historical occupancy charts are not implemented. Real camera operation still requires ezyKam login, desk calibration/employee mapping, secrets and a running reachable worker; no sample data implies a live connection.
