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


def register_generate_store(app, authenticate, root):
    root = Path(root).resolve()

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
