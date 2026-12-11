# Camera and automatic break integration

Python 3.12+ is required. Install `requirements.txt` in an isolated virtual environment. Clone https://github.com/JerryInd/EzyKam-HA-integration into `vendor` and check out reviewed commit `6b6c5375da30a1ea6a0595050805114a6cc3e8c2`. The connector is unofficial; provider API changes can require maintenance.

Export the variables in `.env.example` in the process environment (they are not auto-loaded). Generate separate random secrets of at least 32 characters for `AI_ATTENDANCE_INGEST_TOKEN` and `AI_ATTENDANCE_QR_SECRET`. CRM and worker share the ingest token; the QR secret stays in CRM only. Point `EZYKAM_LIBRARY_PATH` to the cloned repository. Keep `AI_CAMERA_STATE_DIR` private and outside version control.

Run `python login.py`, scan the displayed login.png in ezyKam+, then run `uvicorn worker:app --host 127.0.0.1 --port 8002`. The camera must be online. If multiple cameras are online, explicitly select AI_CAMERA_ID. The YOLO model runs locally using MPS or CPU. Supply a trusted local model via AI_MODEL_PATH or use official yolo11n.pt weights. Evaluate the model/library license for your deployment. Set the vendor-supported telemetry setting off when provisioning Ultralytics.

No images/videos or facial identity data are recorded. Preview is memory-only, protected by a bearer token and CRM admin authorization. The worker sends anonymous people counts and per-desk occupied/empty/uncertain observations every ~5 seconds.

The worker binds localhost. It pushes counts and the current JPEG to the production CRM over HTTPS, so the CRM never needs inbound access to the Mac. CRM holds only the latest preview in process RAM for 15 seconds; no preview is written to disk/database. With multiple Node instances, preview availability depends on which instance receives the request; use a single instance for this POC. Use HTTPS for CRM_BASE_URL in production; never expose the worker directly to the internet. A production service manager must supply secrets, persistent private session/model storage, and automatic restart after reboot. The office Mac must remain awake and online; closing its lid or disconnecting it stops detections. ezyKam session expiry requires QR reauthentication.

Super Admin can provision the production connection through `POST /api/v1/ai/setup` with a cryptographically random 32-byte token encoded as 64 hexadecimal characters. Only its SHA-256 hash is stored. A separate server-only QR signing secret is generated and excluded from default database projections. The endpoint never returns secrets. Environment configuration remains supported and takes precedence. Never rotate a working worker token without updating the worker too.

## Running on the Mindaptix server (Docker)

The camera stream comes through ezyKam cloud WebRTC, so the worker does not need to sit on the office LAN. On the server, from this folder:

```sh
cp .env.example .env            # fill AI_ATTENDANCE_INGEST_TOKEN (openssl rand -hex 32) and CRM_BASE_URL=https://<crm domain>
chmod 600 .env
docker compose build
docker compose run --rm --name ai-login ai-attendance python login.py &
sleep 15 && docker cp ai-login:/state/login.png /tmp/ezykam-login.png   # scan within 4 minutes in ezyKam+
wait
docker compose up -d
curl -s -H "Authorization: Bearer $(grep ^AI_ATTENDANCE_INGEST_TOKEN .env | cut -d= -f2)" http://127.0.0.1:8002/health
```

Give the same token to the CRM: either `AI_ATTENDANCE_INGEST_TOKEN` in the CRM environment or Super Admin `POST /api/v1/ai/setup` with `{"serviceToken": "<token>"}`. The worker port is published on 127.0.0.1 only. The session lives in the `ai-attendance-state` volume; when ezyKam expires it, repeat the login step. Inference is CPU-only YOLO11n at roughly one frame every 5 seconds.

## Automatic breaks

Super Admin configures normalized non-overlapping desk rectangles in AI Attendance → Settings and assigns employees. Calibrate each rectangle to the centre of the detected person at that seat, testing sitting, standing and obstruction cases. Desk assignments are locked after the first employee enrollment each day. Configure changes before the next workday's first enrollment.

Display the office QR (refresh every minute, expiry 90 seconds). Employees scan, log in, explicitly confirm desk monitoring consent and pass the existing office geofence check. Regular attendance remains available without monitoring; NFC is not integrated. Employees can stop monitoring for the remainder of today.

AI starts a break after 90 seconds continuously absent, backdated to first absence. AI ends it after 15 seconds continuously occupied again, backdated to first return. Initial empty desks never create breaks. Uncertain detections reset pending absence; uncertainty during a break or gaps above 45 seconds require review. Offline time does not accumulate as confirmed break time. Checkout stops processing on the next camera update and queues final review.

Super Admin can correct a daily break total with an audited reason via the review queue. Assigned-seat presence cannot prove who occupies the seat; another person can be mistaken for the employee's return. These are estimates requiring review, never automatic payroll/productivity/disciplinary decisions. Raw attendance workedMinutes and task/logout rules remain unchanged.

## Endpoints

- GET/POST `/api/v1/ai/occupancy`: leadership counts / service ingestion.
- GET/PUT `/api/v1/ai/desks`: service gets zones only, employee gets own desk/session, leadership sees team; Super Admin configures assignments.
- POST `/api/v1/ai/setup`: Super Admin provisions the hashed worker token and private QR signing key.
- GET `/api/v1/ai/office-qr`: leadership signed QR image.
- POST `/api/v1/ai/enroll`: employee consent, signed QR, assigned desk, lat/lng/accuracy.
- DELETE `/api/v1/ai/enroll`: employee stops own monitoring.
- PATCH `/api/v1/ai/review`: Super Admin sessionId, reviewed breakSeconds and reason.
- GET `/api/v1/ai/camera`: admin authorized JPEG proxy.
- POST `/api/v1/ai/camera`: authenticated worker pushes the latest JPEG, at most 1 MB, into server RAM.
- GET `/api/v1/ai/reports?date=YYYY-MM-DD&format=csv`: own/team daily report, optional CSV.

POST occupancy requires `Authorization: Bearer <ingest token>` and JSON with `personCount`, `occupiedDesks`, `totalDesks`, ISO `capturedAt`, and `desks: [{deskId, occupied}]`. Occupied is true, false or null for uncertain. Frame timestamp must be at most 15 seconds old or 5 seconds ahead. Counts must be integers 0–1000; occupied desks cannot exceed people or total desks. The server sets attendance/event times.

Reports separate raw duration, confirmed AI breaks, estimated net duration and review status. Net remains empty for unresolved breaks/reviews or open attendance. Occupancy records expire after 30 days via MongoDB TTL; daily sessions/reviews follow attendance retention. Ensure indexes exist when production disables automatic index creation.
