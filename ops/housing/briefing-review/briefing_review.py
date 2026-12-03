"""Release checks for prepared daily KC market briefings. Never creates owner approval."""
import hashlib
import json
import math
import os
import re
import stat
import subprocess
from datetime import date, datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit

class ReviewError(RuntimeError):
    pass

def require(condition, message):
    if not condition:
        raise ReviewError(message)

def sha(path):
    with Path(path).open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()

def read(path):
    try:
        data = json.loads(Path(path).read_text())
        require(isinstance(data, dict), "Invalid document: " + path.name)
        return data
    except (OSError, ValueError) as exc:
        raise ReviewError("Missing or unreadable " + path.name) from exc

def youtube_url(url):
    return isinstance(url, str) and bool(re.fullmatch(
        r"https://(?:youtu\.be/|(?:www\.)?youtube\.com/watch\?v=)[A-Za-z0-9_-]{11}", url))

def source_dates(script, packet, today):
    require(packet.get("date") == script.get("date") == today.isoformat(),
            "Prepared briefing is not for today's date")
    local = packet.get("local") or {}
    sources = script.get("sources")
    require(isinstance(sources, list) and sources, "Missing dated sources")
    local_url = "https://www.realtor.com/research/data/"
    seen_local = False
    for source in sources:
        url = source["url"]
        stamp = source["published"]
        if url == local_url:
            require(local.get("as_of") == stamp and re.fullmatch(r"\d{4}-\d{2}", stamp)
                    and local.get("zips"), "Local source month or observations missing")
            observed, limit = date.fromisoformat(stamp + "-01"), 75
            seen_local = True
        elif url == "https://fred.stlouisfed.org/series/MORTGAGE30US":
            require((packet.get("rate") or {}).get("as_of") == stamp, "Rate packet mismatch")
            observed, limit = date.fromisoformat(stamp), 14
        else:
            article = packet.get("article") or {}
            require(urlsplit(url).scheme == "https" and urlsplit(url).hostname in
                    {"www.realtor.com", "www.redfin.com", "www.zillow.com"} and
                    article.get("url") == url and article.get("published") == stamp, "Article packet mismatch")
            observed, limit = date.fromisoformat(stamp[:10]), 7
        require(0 <= (today - observed).days <= limit, "Source is stale or dated in the future")
    require(seen_local, "No dated local housing evidence")

def audible_video(video):
    probe = subprocess.run(["ffprobe", "-v", "error", "-show_streams", "-of", "json", str(video)],
                           check=True, capture_output=True, timeout=30)
    streams = json.loads(probe.stdout)["streams"]
    require(any(s.get("codec_type") == "video" for s in streams), "Missing video stream")
    audio = [s for s in streams if s.get("codec_type") == "audio"]
    require(len(audio) == 1, "Expected one narration stream")
    measure = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-xerror", "-i", str(video),
                              "-map", "0:a:0", "-af", "volumedetect", "-f", "null", "-"],
                             check=True, capture_output=True, text=True, timeout=180)
    matches = re.findall(r"mean_volume:\s*(-?[\d.]+|-inf) dB", measure.stderr)
    require(len(matches) == 1 and math.isfinite(float(matches[0])) and float(matches[0]) > -48,
            "Narration is silent or too quiet")

def check_chunk(proof, wav, text, reference_hash):
    return (proof.get("textHash") == hashlib.sha256(text.encode()).hexdigest()
            and proof.get("voice") == "Jared-C" and proof.get("backend") in ("local", "modal")
            and proof.get("referenceHash") == reference_hash and wav.is_file()
            and proof.get("audioHash") == sha(wav))

def artifact_hashes(out):
    return {key: sha(out / name) for key, name in {
        "videoHash":"market-briefing.mp4", "scriptHash":"script.json", "sourceHash":"sources.json",
        "posterHash":"segment-0.png", "renderHash":"render-proof.json",
        "publicationHash":"publication.json"}.items()}

def approved_release(out, approval_path, today):
    # Fixed private owner decision file. Rendering and test-mode requests cannot write this.
    metadata = approval_path.lstat() if approval_path.exists() else None
    require(metadata and stat.S_ISREG(metadata.st_mode) and metadata.st_uid == os.getuid()
            and not metadata.st_mode & 0o077, "Missing private owner approval for this briefing")
    approval = read(approval_path)
    require(approval.get("decision") == "publish" and approval.get("reviewer") == "Jared Tolley"
            and approval.get("destinations") == ["youtube:kchomes", "tolley.io/housing"],
            "Missing Jared's explicit YouTube and website approval")
    reviewed = datetime.fromisoformat(approval["reviewedAt"])
    require(reviewed.tzinfo and reviewed <= datetime.now(timezone.utc)
            and reviewed.astimezone().date() == today, "Review must be current")
    hashes = artifact_hashes(out)
    require(approval.get("hashes") == hashes, "Approval does not match these exact artifacts")
    script, packet = read(out / "script.json"), read(out / "sources.json")
    source_dates(script, packet, today)
    render = read(out / "render-proof.json")
    require(render.get("videoHash") == hashes["videoHash"] and render.get("scriptHash") == hashes["scriptHash"]
            and render.get("voice") == "Jared-C", "Render provenance mismatch")
    reference_hash = render.get("referenceHash")
    require(isinstance(reference_hash,str) and re.fullmatch(r"[0-9a-f]{64}", reference_hash),
            "Missing Jared-C reference hash")
    segments = render.get("segments")
    require(isinstance(segments,list) and len(segments) == len(script["segments"]) > 0,
            "Rendered segments do not match script")
    for i, (chunks, segment) in enumerate(zip(segments, script["segments"])):
        require(isinstance(chunks,list) and chunks and " ".join(chunks) == segment["text"].strip(),
                "Narration does not cover complete segment")
        for j, text in enumerate(chunks):
            wav = out / f"segment-{i}-{j}.wav"
            require(check_chunk(read(wav.with_suffix(".qa.json")), wav, text, reference_hash),
                    "Missing verified Jared-C narration chunk")
    audible_video(out / "market-briefing.mp4")
    return hashes

def known_receipt(receipt, intent, out, day, hashes):
    require(receipt.get("status") == "published" and youtube_url(receipt.get("url"))
            and receipt.get("date") == day.isoformat() and receipt.get("video") == str(out / "market-briefing.mp4")
            and receipt.get("hashes") == hashes and intent.get("hashes") == hashes,
            "Upload receipt is ambiguous or belongs to a different artifact; reconciliation required")
