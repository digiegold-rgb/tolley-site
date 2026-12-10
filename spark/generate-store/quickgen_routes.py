"""Private, streamed PNG/MP4 storage for the existing QuickGen FastAPI app.

Register after removing its older PNG-only /generate-jobs routes. Keep all
other QuickGen routes and authentication unchanged. Existing MP4 bytes saved
with a .png extension remain readable with their correct content type.
"""
import os
import re
import tempfile
import shutil
from pathlib import Path

from fastapi import HTTPException, Request
from fastapi.responses import FileResponse

MAX_BYTES = 8 * 1024 * 1024 * 1024
DISK_RESERVE_BYTES = 50 * 1024 * 1024 * 1024


JOB_ID_RE = re.compile(r"[A-Za-z0-9_-]{1,80}")
# Folder names under the store root that are not jobs (e.g. read-only identity refs).
RESERVED_JOB_IDS = {"refs"}
LIVE_ROOT = Path("/home/jelly/growth-engine/shorts/generate-jobs")


def live_cleanup():
    """Where the Spark keeps other files for a gallery job id (live service only)."""
    home = Path.home()
    return {
        # LTX 2.5 worker folders: <id>/{input.json,source.png,raw.mp4,output.mp4,result.json,render.log}
        "job_dirs": [home / "ltx25-jobs"],
        # ComfyUI uploads/outputs named generate-<id>... (Spark Wan image-to-video)
        "comfy_dirs": [home / "comfyui" / "input", home / "comfyui" / "output"],
    }


def comfy_name_re(job_id):
    """Exactly this job's ComfyUI names; never another id that merely starts the same."""
    return re.compile(
        r"generate-" + re.escape(job_id) + r"(\.[A-Za-z0-9]{1,5}|_\d{3,6}(-audio)?_?\.[A-Za-z0-9]{1,5})"
    )


def _tree_stats(folder):
    files = size = 0
    for dirpath, _dirs, names in os.walk(folder, followlinks=False):
        for name in names:
            files += 1
            try:
                size += os.lstat(os.path.join(dirpath, name)).st_size
            except OSError:
                pass
    return files, size


def _rmtree_job_dir(base, job_id):
    """Remove <base>/<job_id> as a real directory directly under base. Symlinks are never followed."""
    base = Path(base)
    if not base.is_dir():
        return None
    dest = base / job_id
    if dest.is_symlink():
        raise ValueError("job folder is a symlink")
    if not dest.is_dir():
        return None
    if dest.resolve().parent != base.resolve():
        raise ValueError("job folder escapes its base")
    files, size = _tree_stats(dest)
    shutil.rmtree(dest)
    return {"files": files, "bytes": size}


def erase_job(root, job_id, cleanup):
    """Erase everything the Spark keeps for one gallery job. Idempotent: nothing there is not an error."""
    if not JOB_ID_RE.fullmatch(job_id) or job_id in RESERVED_JOB_IDS:
        raise ValueError("invalid job id")
    root = Path(root).resolve()
    report = {"store_folder": False, "files": 0, "bytes": 0, "working_dirs": [], "comfy_files": 0}
    store = _rmtree_job_dir(root, job_id)
    if store:
        report["store_folder"] = True
        report["files"] += store["files"]
        report["bytes"] += store["bytes"]
    for base in cleanup.get("job_dirs", []):
        gone = _rmtree_job_dir(base, job_id)
        if gone:
            report["working_dirs"].append(str(base))
            report["files"] += gone["files"]
            report["bytes"] += gone["bytes"]
    pattern = comfy_name_re(job_id)
    for base in cleanup.get("comfy_dirs", []):
        base = Path(base)
        if not base.is_dir():
            continue
        with os.scandir(base) as entries:
            matches = [e for e in entries if pattern.fullmatch(e.name) and e.is_file(follow_symlinks=False)]
        for entry in matches:
            size = entry.stat(follow_symlinks=False).st_size
            os.unlink(entry.path)
            report["comfy_files"] += 1
            report["files"] += 1
            report["bytes"] += size
    return report


def register_generate_store(app, authenticate, root, cleanup=None):
    root = Path(root).resolve()
    if cleanup is None:
        # Only the live store root gets the other Spark locations by default,
        # so a test or scratch root can never reach real files.
        cleanup = live_cleanup() if root == LIVE_ROOT.resolve() else {"job_dirs": [], "comfy_dirs": []}

    def directory(job_id, index):
        if not re.fullmatch(r"[A-Za-z0-9_-]{1,80}", job_id) or not 0 <= index <= 7:
            raise HTTPException(400, "Invalid job or output index")
        dest = (root / job_id).resolve()
        if root not in dest.parents:
            raise HTTPException(400, "Invalid storage path")
        return dest

    @app.put("/generate-jobs/{job_id}/{index}")
    async def put_output(job_id: str, index: int, request: Request):
        authenticate(request)
        folder = directory(job_id, index)
        mime = request.headers.get("content-type", "").split(";")[0]
        if mime not in ("image/png", "video/mp4", "application/mp4"):
            raise HTTPException(415, "Expected PNG or MP4")
        ext = "png" if mime == "image/png" else "mp4"
        limit = MAX_BYTES if ext == "mp4" else 1024 * 1024 * 1024
        declared = request.headers.get("content-length")
        if declared and (not declared.isdigit() or int(declared) > limit):
            raise HTTPException(413, "Output exceeds storage limit (MP4: 8 GiB)")
        folder.mkdir(parents=True, exist_ok=True)
        fd, temp = tempfile.mkstemp(prefix=".upload-", dir=folder)
        total = 0
        try:
            with os.fdopen(fd, "wb") as output:
                async for chunk in request.stream():
                    total += len(chunk)
                    if total > limit:
                        raise HTTPException(413, "Output exceeds storage limit (MP4: 8 GiB)")
                    if shutil.disk_usage(folder).free < DISK_RESERVE_BYTES + len(chunk):
                        raise HTTPException(507, "Storage reserve reached; use a smaller export")
                    output.write(chunk)
                output.flush()
                os.fsync(output.fileno())
            if total == 0:
                raise HTTPException(400, "Empty output")
            with open(temp, "rb") as check:
                signature = check.read(12)
            if (ext == "png" and not signature.startswith(b"\x89PNG\r\n\x1a\n")) or (ext == "mp4" and signature[4:8] != b"ftyp"):
                raise HTTPException(415, "Output does not match its media type")
            os.chmod(temp, 0o600)
            os.replace(temp, folder / f"{index}.{ext}")
            return {"ok": True, "bytes": total, "content_type": "image/png" if ext == "png" else "video/mp4"}
        finally:
            Path(temp).unlink(missing_ok=True)

    @app.get("/generate-jobs/{job_id}/{index}")
    async def get_output(job_id: str, index: int, request: Request):
        authenticate(request)
        folder = directory(job_id, index)
        for ext in ("mp4", "png"):
            dest = folder / f"{index}.{ext}"
            if dest.is_file():
                with dest.open("rb") as source:
                    signature = source.read(12)
                mime = "video/mp4" if signature[4:8] == b"ftyp" else "image/png"
                return FileResponse(dest, media_type=mime, headers={"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"})
        raise HTTPException(404, "Output not found")

    @app.delete("/generate-jobs/{job_id}/{index}")
    async def delete_output(job_id: str, index: int, request: Request):
        """Erase one stored output (both extensions). 404 when already gone."""
        authenticate(request)
        if job_id in RESERVED_JOB_IDS:
            raise HTTPException(400, "Invalid job id")
        folder = directory(job_id, index)
        removed = 0
        for ext in ("mp4", "png"):
            dest = folder / f"{index}.{ext}"
            if dest.is_file():
                dest.unlink()
                removed += 1
        if folder.is_dir() and not any(folder.iterdir()):
            folder.rmdir()
        if not removed:
            raise HTTPException(404, "Output not found")
        return {"ok": True, "removed": removed}

    @app.delete("/generate-jobs/{job_id}")
    async def delete_job(job_id: str, request: Request):
        """Erase a whole job: store folder (outputs, posters, temp/stray files) plus the
        LTX working folder and ComfyUI files for that id. Always 200 when valid; the
        body says what was removed, so "nothing left" is a success, not a 404."""
        authenticate(request)
        if not JOB_ID_RE.fullmatch(job_id) or job_id in RESERVED_JOB_IDS:
            raise HTTPException(400, "Invalid job id")
        try:
            report = erase_job(root, job_id, cleanup)
        except ValueError as exc:
            raise HTTPException(400, str(exc))
        return {"ok": True, **report}
