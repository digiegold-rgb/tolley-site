"""Shared housing job lock, atomic receipts, and bounded voice fallback costs."""
import fcntl
import json
import os
import time
import uuid
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path

BASE = Path(__file__).resolve().parent
STATE = BASE / "state"

def load_environment():
    from dotenv import load_dotenv
    load_dotenv(Path.home() / ".config/autopilot.env", override=False)
    os.environ.setdefault("COMFYUI_URL", "http://127.0.0.1:8189")
    os.environ.setdefault("COMFY_URL", os.environ["COMFYUI_URL"])
    os.environ.setdefault("LISTINGS_LOCAL_VOICE", "Jared-C")
    os.environ.setdefault("LISTINGS_TTS_BACKEND", "modal")
    os.environ.setdefault("HOUSING_LISTING_SOURCE", "redfin")
    os.environ.setdefault("LISTINGS_TARGET_WPM", "165")
    os.environ.setdefault("HOUSING_BOUNDED_TTS", "1")
    os.environ.setdefault("HOUSING_LOCAL_TTS_TIMEOUT", "300")
    os.environ.setdefault("LISTINGS_BUILD_WORKERS", "1")
    os.environ.setdefault("LISTINGS_QA_MISS_HARD", "0.15")
    os.environ.setdefault("LISTINGS_FACEBOOK", "0")
    os.environ.setdefault("LISTINGS_PINTEREST", "0")
    os.environ.setdefault("LISTINGS_NOTIFY", "0")

def save(path, value):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text(json.dumps(value, indent=2))
    tmp.replace(path)

@contextmanager
def job_lock(timeout=60):
    STATE.mkdir(exist_ok=True)
    with (STATE / "housing-video.lock").open("a") as f:
        deadline = time.monotonic() + timeout
        while True:
            try:
                fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
                break
            except BlockingIOError:
                if time.monotonic() >= deadline:
                    raise RuntimeError("Another housing video job is running; retry later")
                time.sleep(2)
        try:
            yield
        finally:
            fcntl.flock(f, fcntl.LOCK_UN)

@contextmanager
def budget_file():
    STATE.mkdir(exist_ok=True)
    with (STATE / "voice-budget.lock").open("a") as f:
        fcntl.flock(f, fcntl.LOCK_EX)
        path = STATE / ("voice-budget-" + datetime.now().strftime("%Y-%m-%d") + ".json")
        data = json.loads(path.read_text()) if path.exists() else {"calls": {}}
        yield data
        save(path, data)

def reserve_cloud_voice(work_item=None):
    # synthesize_budget has a server-side 360-second limit. Reserve $0.25
    # per attempt, above the existing L40S GPU estimate plus CPU/memory.
    with budget_file() as data:
        cap = float(os.environ.get("HOUSING_CLOUD_DAILY_USD", "3"))
        used = sum(c["reservedUsd"] for c in data["calls"].values())
        if used + .25 > cap + 1e-9:
            raise RuntimeError("Housing cloud-voice daily budget reached")
        token = uuid.uuid4().hex
        data["calls"][token] = {"reservedUsd": .25, "status": "reserved", "workItem": work_item}
        return token

def settle_cloud_voice(token, seconds):
    with budget_file() as data:
        data["calls"][token].update(status="complete", wallSeconds=seconds,
                                    estimatedUsd=round(seconds * 2.10 / 3600, 4))
        # Measured runtime plus startup allowance; an estimate, not an invoice.
        # Unknown/failed calls keep their full reservation.
        data["calls"][token]["reservedUsd"] = min(.25, round(seconds * 2.10 / 3600 + .03, 4))
