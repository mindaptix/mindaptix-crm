# Camera + YOLO worker for the Mindaptix server (Linux, CPU inference).
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 \
    EZYKAM_LIBRARY_PATH=/opt/ezykam \
    AI_CAMERA_STATE_DIR=/state \
    AI_MODEL_PATH=/opt/models/yolo11n.pt \
    YOLO_CONFIG_DIR=/tmp/ultralytics \
    YOLO_OFFLINE=1

RUN apt-get update \
 && apt-get install -y --no-install-recommends git libgl1 libglib2.0-0 ffmpeg ca-certificates \
 && rm -rf /var/lib/apt/lists/*

# Pinned, reviewed commit of the unofficial ezyKam connector.
RUN git clone https://github.com/JerryInd/EzyKam-HA-integration.git /opt/ezykam \
 && git -C /opt/ezykam checkout 6b6c5375da30a1ea6a0595050805114a6cc3e8c2

WORKDIR /app
COPY requirements.txt .
# CPU-only torch keeps the image small; the server has no GPU passthrough.
RUN pip install --no-cache-dir torch torchvision --index-url https://download.pytorch.org/whl/cpu \
 && pip install --no-cache-dir -r requirements.txt -r /opt/ezykam/requirements.txt

RUN mkdir -p /opt/models /tmp/ultralytics \
 && yolo settings sync=False >/dev/null \
 && cd /opt/models && python -c "from ultralytics import YOLO; YOLO('yolo11n.pt')"

COPY worker.py login.py ./
RUN useradd --system --uid 10001 worker && mkdir -p /state && chown worker /state /tmp/ultralytics
USER worker

EXPOSE 8002
CMD ["uvicorn", "worker:app", "--host", "0.0.0.0", "--port", "8002"]
