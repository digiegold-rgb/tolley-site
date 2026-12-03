"""One annual metro housing stock brief per destination. Default is local preview."""
import argparse
import fcntl
import json
import os
import re
import sqlite3
import subprocess
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path

import requests
from PIL import Image, ImageDraw, ImageFont
from census_units import STATES, fetch

HOME = Path.home()
REPO = Path(__file__).resolve().parents[2]
SNAPSHOT = REPO / "lib/housing-intelligence/census-units-2025.json"
STATE = HOME / ".local/state/tolley-housing-briefs"
HUB = "https://www.tolley.io/housing"
VERSION = "census-housing-units-2025-kc"
TITLE = "How many homes are in Kansas City area counties? Census estimates for 2025"
SOURCE = "U.S. Census Bureau, Population Estimates Program, Vintage 2025"
CREDIT = "Jared Tolley | Your KC Homes LLC | United Real Estate Kansas City | Equal Housing Opportunity"
CALL = "Call Jared at 913-283-3826."
PAGE = "61555888952525"

def message(rows):
    lines = [f"{r['area']}: {r['current']:,}" for r in rows]
    return "\n".join(["Estimated total housing units on July 1, 2025", "", *lines, "",
                      "The Census estimate includes occupied and vacant housing units.", SOURCE, CREDIT, CALL])

def render(rows, target):
    fontpath = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
    with tempfile.TemporaryDirectory() as tmp:
        for i, row in enumerate(rows):
            frame = Image.new("RGB", (1280, 720), "#132e37")
            draw = ImageDraw.Draw(frame)
            for y, size, color, line in [
                (87, 34, "#bde1d4", "Kansas City area  /  Housing stock"),
                (172, 48, "white", row["area"]), (257, 92, "white", f"{row['current']:,}"),
                (382, 37, "white", "Estimated housing units on July 1, 2025"),
                (448, 32, "#bde1d4", f"July 1, 2024 estimate: {row['previous']:,}"),
                (583, 24, "#bde1d4", SOURCE), (625, 20, "white", CREDIT), (662, 24, "white", CALL),
            ]:
                draw.text((80, y), line, font=ImageFont.truetype(fontpath, size), fill=color)
            frame.save(Path(tmp) / f"{i:02}.png")
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-framerate", "1/5", "-i",
                        str(Path(tmp) / "%02d.png"), "-r", "24", "-pix_fmt", "yuv420p",
                        "-codec:v", "libx264", "-threads", "2", "-movflags", "+faststart", str(target)], check=True)

def facebook(text):
    path = HOME / ".openclaw/workspace-socialite/credentials/facebook.env"
    values = dict(line.split("=",1) for line in path.read_text().splitlines() if "=" in line and not line.startswith("#"))
    response = requests.get("https://graph.facebook.com/v18.0/me/accounts",
                            headers={"Authorization":"Bearer "+values["FACEBOOK_USER_ACCESS_TOKEN"].strip()},
                            params={"fields":"id,name,tasks,access_token","limit":100}, timeout=20)
    response.raise_for_status()
    matches = [r for r in response.json()["data"] if r.get("id") == PAGE and
               "CREATE_CONTENT" in r.get("tasks", []) and r.get("name","").casefold() in ("your kc homes","your kc homes llc")]
    if len(matches) != 1 or not matches[0].get("access_token"):
        raise ValueError("Owner-specified Facebook destination and publishing task unverified")
    token = matches[0]["access_token"]
    def send():
        response = requests.post(f"https://graph.facebook.com/v18.0/{PAGE}/feed",
                                 headers={"Authorization": "Bearer "+token},
                                 data={"message": text, "link": HUB+"?utm_source=facebook&utm_campaign=census-2025"}, timeout=30)
        response.raise_for_status()
        identity = response.json().get("id", "")
        if not re.fullmatch(PAGE+r"_\d+", identity):
            raise ValueError("Expected a Facebook page post receipt")
        return identity
    return send

def youtube(rows, text, workdir):
    sys.path.insert(0, str(HOME / "content-autopilot"))
    from publishers.youtube_publisher import _get_youtube_service, upload
    svc = _get_youtube_service("kchomes")
    channels = svc.channels().list(part="snippet", mine=True).execute()["items"]
    if len(channels) != 1 or channels[0]["snippet"].get("customUrl","").lower() != "@yourkchomes":
        raise ValueError("Expected the Your KC Homes channel")
    target = workdir / "brief.mp4"
    render(rows, target)
    def send():
        url = upload(str(target), TITLE, text+"\n"+HUB+"?utm_source=youtube&utm_campaign=census-2025\n"+
                     "\n".join(sorted({r["source"] for r in rows})), ["Kansas City housing", "U.S. Census Bureau"],
                     channel="kchomes", contains_synthetic_media=False)
        if not re.fullmatch(r"https://youtu\.be/[\w-]{11}", url or ""):
            raise ValueError("Expected a YouTube video receipt")
        return url
    return send

def google(text):
    path = HOME / ".openclaw/workspace-socialite/credentials/gbp.env"
    values = dict(line.split("=",1) for line in path.read_text().splitlines() if "=" in line and not line.startswith("#"))
    account = values.get("GBP_ACCOUNT_ID","").removeprefix("accounts/")
    location = values.get("GBP_LOCATION_ID","").removeprefix("locations/")
    if not re.fullmatch(r"\d+",account) or not re.fullmatch(r"\d+",location) or values.get('GBP_BUSINESS_NAME') != 'Your KC Homes LLC':
        raise ValueError("Google Business Profile account and location required")
    auth = requests.post("https://oauth2.googleapis.com/token", data={
        "client_id": values["GBP_CLIENT_ID"], "client_secret": values["GBP_CLIENT_SECRET"],
        "refresh_token": values["GBP_REFRESH_TOKEN"], "grant_type": "refresh_token"}, timeout=20)
    auth.raise_for_status()
    headers = {"Authorization": "Bearer "+auth.json()["access_token"]}
    profile = requests.get("https://mybusinessbusinessinformation.googleapis.com/v1/locations/"+location,
                           headers=headers, params={"readMask":"name,title,phoneNumbers"}, timeout=20)
    profile.raise_for_status()
    verified = profile.json()
    if verified.get("title") != values.get("GBP_BUSINESS_NAME"):
        raise ValueError("Google Business Profile title mismatch")
    phone = re.sub(r"\D", "", verified.get("phoneNumbers",{}).get("primaryPhone",""))
    if phone not in ("9132833826", "19132833826"):
        raise ValueError("Verified Google profile phone does not match Jared")
    parent = f"accounts/{account}/locations/{location}"
    def send():
        response = requests.post("https://mybusiness.googleapis.com/v4/"+parent+"/localPosts", headers=headers,
                                 json={"languageCode":"en-US","summary":text,"topicType":"STANDARD","callToAction":{
                                     "actionType":"CALL"}}, timeout=30)
        response.raise_for_status()
        identity = response.json().get("name","")
        if not re.fullmatch(re.escape(parent)+r"/localPosts/[\w-]+", identity):
            raise ValueError("Expected a Google local post receipt")
        return identity
    return send

def record(db, channel, status, evidence):
    with db:
        db.execute("INSERT INTO attempts VALUES(?,?,?,?,?)",(VERSION,channel,datetime.now(timezone.utc).isoformat(),status,evidence))

def dispatch(db, channel, prepare):
    previous = db.execute("SELECT status FROM attempts WHERE edition=? AND channel=? ORDER BY rowid DESC LIMIT 1",
                          (VERSION,channel)).fetchone()
    if previous and previous[0] in ("accepted","in_flight","unknown"):
        return previous[0]
    try:
        send = prepare()
    except Exception as exc:
        # Exception text can include credentials in signed provider URLs.
        record(db,channel,"preflight_failed",type(exc).__name__)
        return "preflight_failed"
    record(db,channel,"in_flight","")
    try:
        receipt = send()
    except requests.HTTPError as exc:
        # A definitive content rejection can be retried after a corrected account or quota reset.
        code = exc.response.status_code if exc.response is not None else None
        rejected = code in (400,401,403,404,422,429)
        status = "provider_rejected" if rejected else "unknown"
        record(db,channel,status,f"HTTP {code}")
        return status
    except Exception as exc:
        record(db,channel,"unknown",type(exc).__name__)
        return "unknown"
    record(db,channel,"accepted",receipt)
    return "accepted"

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--publish",action="store_true")
    ap.add_argument("--preview-video",type=Path)
    args = ap.parse_args()
    rows = [row for code in STATES for row in fetch(code)]
    if rows != json.loads(SNAPSHOT.read_text()):
        raise SystemExit("Census source changed. Review the new vintage or revision before distribution.")
    text = message(rows)
    if args.preview_video:
        render(rows,args.preview_video)
    if not args.publish:
        print(text)
        return
    # Require the deployed website to have the same approved facts before sharing links.
    response = requests.get("https://www.tolley.io/api/housing/area-briefs", timeout=20)
    response.raise_for_status()
    live = response.json()["areas"]
    if [{k:r[k] for k in rows[0]} for r in live] != rows:
        raise SystemExit("Published website and Census snapshot differ.")
    os.umask(0o077)
    STATE.mkdir(parents=True,exist_ok=True)
    with (STATE/"publish.lock").open("a") as lock, tempfile.TemporaryDirectory() as tmp:
        fcntl.flock(lock,fcntl.LOCK_EX)
        db = sqlite3.connect(STATE/"receipts.sqlite3")
        db.execute("CREATE TABLE IF NOT EXISTS attempts(edition TEXT,channel TEXT,observed TEXT,status TEXT,evidence TEXT)")
        adapters = {"website":lambda:lambda:response.url,"facebook":lambda:facebook(text),
                    "google":lambda:google(text),"youtube":lambda:youtube(rows,text,Path(tmp))}
        outcomes = {channel:dispatch(db,channel,prepare) for channel,prepare in adapters.items()}
        print(json.dumps(outcomes))
        if any(v != "accepted" for v in outcomes.values()):
            raise SystemExit(1)

if __name__ == "__main__":
    main()
