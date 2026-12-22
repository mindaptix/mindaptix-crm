"""Local CP Plus WebRTC -> YOLO -> authenticated CRM desk observations.

No facial recognition, identity embeddings or recording. Preview is memory-only.
"""
import asyncio
import contextlib
import hmac
import json
import os
import sys
import time
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path

import aiohttp
import cv2
from fastapi import FastAPI, Header, HTTPException, Response

sys.path.insert(0, os.environ["EZYKAM_LIBRARY_PATH"])
from custom_components.ezykam.core import EzykamClient
from custom_components.ezykam.core.discovery import discover
from custom_components.ezykam.core.models import AuthSession
from custom_components.ezykam.core.mqtt import EzykamMqttClient, user_topic
from custom_components.ezykam.core.webrtc import SessionRouter, WebRtcSession, PROFILE_SUB

latest_frame = None
latest_frame_time = 0.0
latest_jpeg = None
last_publish = 0.0
last_error = "Starting"

def token():
    value = os.environ.get("AI_ATTENDANCE_INGEST_TOKEN", "")
    if len(value) < 32:
        raise RuntimeError("Configure a random service token of at least 32 characters")
    return value

def authorize(value):
    if not hmac.compare_digest(value or "", "Bearer " + token()):
        raise HTTPException(401, "Service authentication required")

def classify_desks(boxes, zones):
    observations = []
    for zone in zones:
        if zone.get("visibility") == "LIMITED":
            observations.append({"deskId": zone["deskId"], "occupied": None})
            continue
        matches = [b for b in boxes if zone["x"] <= b[0] <= zone["x"] + zone["width"] and zone["y"] <= b[1] <= zone["y"] + zone["height"]]
        # Multiple people / weak detections cannot reliably describe this seat.
        occupied = None if len(matches) > 1 or any(b[2] < .65 for b in matches) else bool(matches)
        observations.append({"deskId": zone["deskId"], "occupied": occupied})
    return observations

def clock_offset(date_header, sent_at, received_at):
    """Seconds to add to this host's clock to match the CRM's clock.

    The CRM rejects observations older than 15 seconds, so a host whose time
    sync is broken would otherwise have every update refused.
    """
    try:
        crm_time = parsedate_to_datetime(date_header).timestamp()
    except (TypeError, ValueError):
        return 0.0
    # The header has whole-second precision, so aim for the middle of that second.
    return crm_time + .5 - (sent_at + received_at) / 2

async def camera_loop():
    global latest_frame, latest_frame_time, last_error
    while True:
        client = mqtt = rtc = None
        try:
            path = Path(os.environ.get("AI_CAMERA_STATE_DIR", ".state")) / "session.json"
            auth = AuthSession.from_dict(json.loads(path.read_text()))
            client = EzykamClient(auth=auth, region=auth.region)
            inventory = await discover(client)
            camera_id = os.environ.get("AI_CAMERA_ID")
            cameras = [c for c in inventory.cameras if c.online and (not camera_id or c.device_id == camera_id)]
            if len(cameras) != 1:
                raise RuntimeError("Select one online camera using AI_CAMERA_ID")
            credentials = await client.request("/api/hybrid/getMsid", {})
            msid = str(credentials["msid"])
            router = SessionRouter()
            mqtt = EzykamMqttClient(msid=msid, password=str(credentials.get("password") or ""), on_message=router.dispatch)
            mqtt.subscribe(user_topic(msid), qos=1)
            await mqtt.start()
            await mqtt.wait_connected(timeout=25)
            async def on_frame(frame):
                global latest_frame, latest_frame_time
                latest_frame = frame.to_ndarray(format="bgr24")
                latest_frame_time = time.monotonic()
            rtc = WebRtcSession(client=client, mqtt=mqtt, router=router, camera=cameras[0], profile=PROFILE_SUB, on_video_frame=on_frame)
            await rtc.start(connect_timeout=45)
            connected = time.monotonic()
            while time.monotonic() - max(latest_frame_time, connected) < 30:
                await asyncio.sleep(2)
            raise RuntimeError("No fresh frames")
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            last_error = "Camera unavailable: " + type(exc).__name__
            print(last_error, flush=True)  # Never print provider payloads/credentials.
        finally:
            for obj, method in [(rtc, "stop"), (mqtt, "stop"), (client, "close")]:
                if obj:
                    with contextlib.suppress(Exception):
                        await getattr(obj, method)()
        await asyncio.sleep(10)

async def detection_loop():
    global latest_jpeg, last_publish, last_error
    from ultralytics import YOLO
    import torch
    model = await asyncio.to_thread(YOLO, os.environ.get("AI_MODEL_PATH", "yolo11n.pt"))
    device = "mps" if torch.backends.mps.is_available() else "cpu"
    base = os.environ["CRM_BASE_URL"].rstrip("/")
    if not base.startswith("https://") and not base.startswith(("http://127.0.0.1:", "http://localhost:")):
        raise RuntimeError("CRM_BASE_URL must use HTTPS outside localhost")
    headers = {"Authorization": "Bearer " + token()}
    async with aiohttp.ClientSession(headers=headers, timeout=aiohttp.ClientTimeout(total=15)) as http:
        while True:
            try:
                if latest_frame is None or time.monotonic() - latest_frame_time > 10:
                    await asyncio.sleep(2)
                    continue
                sent_at = time.time()
                async with http.get(base + "/api/v1/ai/desks") as response:
                    offset = clock_offset(response.headers.get("Date"), sent_at, time.time())
                    response.raise_for_status()
                    zones = (await response.json())["zones"]
                frame, frame_time = latest_frame.copy(), latest_frame_time
                results = await asyncio.to_thread(model.predict, frame, classes=[0], conf=.35, imgsz=960, device=device, verbose=False)
                if time.monotonic() - frame_time > 10:
                    continue
                boxes = []
                for box in results[0].boxes:
                    x1,y1,x2,y2 = box.xyxyn[0].tolist()
                    boxes.append(((x1+x2)/2, (y1+y2)/2, float(box.conf[0])))
                desks = classify_desks(boxes, zones)
                unknown = any(d["occupied"] is None for d in desks)
                counts = {"personCount": len(boxes), "occupiedDesks": sum(d["occupied"] is True for d in desks), "totalDesks": len(zones), "desks": desks,
                          "capturedAt": datetime.fromtimestamp(time.time()+offset-(time.monotonic()-frame_time), timezone.utc).isoformat()}
                async with http.post(base + "/api/v1/ai/occupancy", json=counts) as response:
                    response.raise_for_status()
                # Authorized preview only. Raw frames are never written to disk.
                ok, jpeg = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, 70])
                if ok:
                    latest_jpeg = jpeg.tobytes()
                    async with http.post(base + "/api/v1/ai/camera", data=latest_jpeg, headers={"Content-Type": "image/jpeg"}) as response:
                        response.raise_for_status()
                last_publish = time.monotonic()
                last_error = "Uncertain desk observation" if unknown else ""
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                last_error = "Detection/update unavailable: " + type(exc).__name__
                print(last_error, flush=True)
            await asyncio.sleep(5)

@asynccontextmanager
async def lifespan(app):
    token()
    camera = asyncio.create_task(camera_loop())
    detection = asyncio.create_task(detection_loop())
    try:
        yield
    finally:
        for task in [camera, detection]:
            task.cancel()
        await asyncio.gather(camera, detection, return_exceptions=True)

app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)

@app.get("/health")
async def health(authorization: str | None = Header(default=None)):
    authorize(authorization)
    return {"cameraOnline": latest_frame is not None and time.monotonic()-latest_frame_time < 10,
            "aiOnline": bool(last_publish) and time.monotonic()-last_publish < 30, "status": last_error or "Connected"}

@app.get("/snapshot")
async def snapshot(authorization: str | None = Header(default=None)):
    authorize(authorization)
    if latest_jpeg is None or time.monotonic()-last_publish > 15 or time.monotonic()-latest_frame_time > 10:
        raise HTTPException(503, "No fresh camera preview")
    return Response(latest_jpeg, media_type="image/jpeg", headers={"Cache-Control": "no-store"})
