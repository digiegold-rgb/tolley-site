"""Generate-only Wan 2.2 worker. Private bytes in/out; no fal calls or retries.

Reuses the proven immutable ComfyUI image and model volume. Each GPU processes
one scene at a time; two different projects can run on separate H100 containers.
The model stays warm for two minutes after activity, then scales to zero.
"""
import json
import re
import subprocess
import time
from pathlib import Path
import modal

app = modal.App("tolley-generate-video")
image = modal.Image.from_id("im-dVbYMOnzQkyfX4hr67Oedc").add_local_file(Path(__file__).with_name("shop_video_wan.json"), "/opt/shop_video_wan.json")
models = modal.Volume.from_name("vater-wan22-models")
_process = None
_log = None

@app.function(image=image, volumes={"/models": models}, gpu="H100", cpu=4, memory=131072,
              timeout=900, retries=0, max_containers=2, min_containers=0, scaledown_window=120)
def render(job_id: str, image_bytes: bytes, prompt: str, negative_prompt: str = "",
           aspect: str = "9:16", seed: int = 0):
    started = time.monotonic()
    if not re.fullmatch(r"[a-zA-Z0-9_-]{10,80}", job_id):
        raise ValueError("Invalid job ID")
    if not image_bytes or len(image_bytes) > 20 * 1024 * 1024:
        raise ValueError("Starting image must be under 20 MB")
    if not prompt.strip() or len(prompt) > 12000:
        raise ValueError("Invalid motion prompt")
    dimensions = {"9:16": (720, 1280), "16:9": (1280, 720), "1:1": (720, 720)}
    if aspect not in dimensions:
        raise ValueError("Unsupported aspect ratio")
    width, height = dimensions[aspect]
    import random
    import shutil
    import urllib.request
    directory = Path("/tmp/generate") / job_id
    directory.mkdir(parents=True, exist_ok=True)
    for sub in ("diffusion_models", "vae", "text_encoders", "loras", "clip_vision"):
        src, dst = Path("/models") / sub, Path("/opt/ComfyUI/models") / sub
        if src.exists() and not dst.is_symlink():
            if dst.is_dir():
                shutil.rmtree(dst)
            elif dst.exists():
                dst.unlink()
            dst.symlink_to(src)
    name = f"generate-{job_id}.png"
    (Path("/opt/ComfyUI/input") / name).write_bytes(image_bytes)
    text = Path("/opt/shop_video_wan.json").read_text()
    values = {"IMAGE_NAME": name, "POSITIVE_PROMPT": prompt, "NEGATIVE_PROMPT": negative_prompt, "FILENAME_PREFIX": f"generate-{job_id}"}
    for key, value in values.items():
        text = text.replace('"{{' + key + '}}"', json.dumps(value))
    numbers = {"WIDTH": width, "HEIGHT": height, "NUM_FRAMES": 81, "TOTAL_STEPS": 20, "HANDOFF_STEP": 10, "CFG": 3.5, "SHIFT": 5, "SEED": seed or random.randrange(1, 2**31), "FRAME_RATE": 16, "LORA_STRENGTH": 0, "START_LATENT_STRENGTH": 1, "END_LATENT_STRENGTH": 0}
    for key, value in numbers.items():
        text = text.replace("{{" + key + "}}", str(value))
    workflow = json.loads(text)
    workflow.pop("_comment", None)
    # Use base I2V weights without an unrelated style LoRA. The inherited L40S
    # recipe swaps half its transformer blocks to CPU; H100 has room for them.
    workflow["13"]["inputs"]["blocks_to_swap"] = 0
    workflow.pop("22", None)
    workflow.pop("23", None)
    for node in workflow.values():
        node.pop("_comment", None)
    for key in ("20", "21"):
        workflow[key]["inputs"].pop("lora", None)
        workflow[key]["inputs"]["attention_mode"] = "sageattn"
    global _process, _log
    if _process is None or _process.poll() is not None:
        _log = open("/tmp/generate-comfy.log", "ab")
        _process = subprocess.Popen(["python3", "main.py", "--listen", "127.0.0.1", "--port", "8188", "--disable-auto-launch"], cwd="/opt/ComfyUI", stdout=_log, stderr=subprocess.STDOUT)
    proc = _process
    def read(endpoint):
        with urllib.request.urlopen("http://127.0.0.1:8188/" + endpoint, timeout=10) as response:
            return json.loads(response.read())
    try:
        deadline = time.monotonic() + 90
        while time.monotonic() < deadline:
            if proc.poll() is not None:
                raise RuntimeError("Modal model process exited during startup")
            try:
                read("system_stats")
                break
            except Exception:
                time.sleep(2)
        else:
            raise RuntimeError("Modal model process startup timed out")
        body = json.dumps({"prompt": workflow, "client_id": job_id}).encode()
        request = urllib.request.Request("http://127.0.0.1:8188/prompt", data=body, headers={"Content-Type": "application/json"})
        with urllib.request.urlopen(request, timeout=30) as response:
            prompt_id = json.loads(response.read())["prompt_id"]
        print(f"Generate render submitted: {job_id}, {width}x{height}, 20 steps", flush=True)
        deadline = time.monotonic() + 780
        while time.monotonic() < deadline:
            if proc.poll() is not None:
                raise RuntimeError("Modal model process exited during generation; inspect its saved process log")
            item = read("history/" + prompt_id).get(prompt_id)
            if item:
                status = item.get("status", {})
                if status.get("status_str") == "error":
                    raise RuntimeError("Modal product motion workflow failed; inspect its saved process log")
                if status.get("completed"):
                    for node in item.get("outputs", {}).values():
                        for entry in node.get("videos", []) + node.get("gifs", []):
                            path = (Path("/opt/ComfyUI/output") / entry.get("subfolder", "") / entry["filename"]).resolve()
                            if path.is_relative_to("/opt/ComfyUI/output") and path.suffix == ".mp4":
                                output = directory / "preview.mp4"
                                subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(path), "-t", "5", "-c:v", "copy", "-an", "-movflags", "+faststart", str(output)], check=True, timeout=45)
                                result = output.read_bytes()
                                path.unlink(missing_ok=True)
                                output.unlink(missing_ok=True)
                                print(f"Generate render complete: {job_id}, {len(result)} bytes, {time.monotonic() - started:.1f}s", flush=True)
                                return result
                    raise RuntimeError("Modal product motion returned no MP4")
            time.sleep(3)
        raise RuntimeError("Modal product motion exceeded its execution window")
    finally:
        # Keep ComfyUI and its model loaded until Modal scales this container down.
        (Path("/opt/ComfyUI/input") / name).unlink(missing_ok=True)
