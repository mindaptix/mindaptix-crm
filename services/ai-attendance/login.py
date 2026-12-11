"""QR login without printing session secrets or device IDs."""
import asyncio
import json
import os
import sys
from pathlib import Path

sys.path.insert(0, os.environ["EZYKAM_LIBRARY_PATH"])
from custom_components.ezykam.core import EzykamClient, QrLoginFlow

async def main():
    directory = Path(os.environ.get("AI_CAMERA_STATE_DIR", ".state"))
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    async with EzykamClient() as client:
        flow = QrLoginFlow(client)
        challenge = await flow.start()
        if not challenge.image_png:
            raise RuntimeError("Camera provider did not return a QR image")
        image = directory / "login.png"
        image.write_bytes(challenge.image_png)
        image.chmod(0o600)
        print(f"Scan this ezyKam QR: {image.resolve()}", flush=True)
        await flow.wait_for_approval(timeout=240)
        session = directory / "session.json"
        # Create with restricted permissions before writing live session data.
        fd = os.open(session, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "w") as output:
            json.dump(client.auth.to_dict(), output)
        session.chmod(0o600)
        print("Camera login verified and session saved privately.", flush=True)

if __name__ == "__main__":
    try:
        asyncio.run(main())
    except Exception as exc:
        print(f"Camera login failed ({type(exc).__name__}); retry the QR login.", flush=True)
        sys.exit(1)
