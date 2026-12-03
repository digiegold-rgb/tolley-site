"""Render a narrated, source-bound market preview. This module cannot publish."""
from __future__ import annotations
import argparse
import hashlib
import json
import math
import os
import re
import subprocess
import sys
from datetime import datetime, timezone
from functools import lru_cache
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageOps

ROOT = Path(__file__).resolve().parents[2]
W, H, FPS = 1920, 1080, 24
NAVY, CREAM, TEAL, LIME, ORANGE = "#102C38", "#F5F2EA", "#007D78", "#C7F16E", "#D9673B"
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"

def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()

def save(path, value):
    Path(path).write_text(json.dumps(value, indent=2))

@lru_cache(maxsize=64)
def font(size, bold=False):
    return ImageFont.truetype(BOLD if bold else FONT, size)

def label(draw, xy, text, size=28, color=NAVY, bold=False, anchor=None):
    draw.text(xy, text, font=font(size, bold), fill=color, anchor=anchor)

def probe(path):
    return json.loads(subprocess.check_output(["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", str(path)]))

def make_story(packet):
    """Restrict this edition to the verified same-month metro comparison."""
    def row(period):
        matches = [s for s in packet["sources"] if s["period"] == period and s["periodType"] == "month"
                   and "CBSA%20" in s["url"] and s["url"].startswith("https://www2.census.gov/econ/bps/")]
        if len(matches) != 1:
            raise ValueError("Expected one original monthly metro source")
        rows = [r for r in matches[0]["rows"] if r["code"] == "28140"]
        if len(rows) != 1 or sum(rows[0]["unitsByBuildingSize"].values()) != rows[0]["total"]:
            raise ValueError("Metro units do not reconcile")
        return rows[0]
    previous, current = row("2025-10"), row("2026-10")
    # The narration is intentionally authored for this exact edition; changed
    # data must get a new story, not silently reuse today's spoken numbers.
    if (previous["total"], current["total"], previous["unitsByBuildingSize"]["one"],
        current["unitsByBuildingSize"]["one"], previous["unitsByBuildingSize"]["fiveOrMore"],
        current["unitsByBuildingSize"]["fiveOrMore"]) != (727, 1087, 554, 532, 161, 481):
        raise ValueError("Source revision requires a new script")
    segments = [
        {"kind":"hook", "text":"Housing units authorized across the Kansas City metro jumped nearly fifty percent. But the type of housing behind that number matters."},
        {"kind":"total", "text":"In October, permits authorized one thousand eighty-seven housing units across the Kansas City metro, compared with seven hundred twenty-seven a year earlier."},
        {"kind":"mix", "text":"Most of that increase came from units in buildings with five or more homes: four hundred eighty-one, up from one hundred sixty-one."},
        {"kind":"single", "text":"Meanwhile, permits for single-unit houses fell from five hundred fifty-four to five hundred thirty-two. So a bigger construction headline doesn't mean more single-family choices right now."},
        {"kind":"meaning", "text":"These are permits, not completed homes or listings. For your move, check the home type, actual availability, total monthly cost, and the drive to your everyday destinations."},
        {"kind":"contact", "text":"I'm Jared with Your Kansas City Homes. Tell me your area and when you need to move. Call me at the number on screen."},
    ]
    return {"title":"KC housing units authorized rose 49.5%. What changed?",
            "edition":"kc-permits-2026-10", "voice":"Jared-C", "scope":"Kansas City MO-KS metro (CBSA 28140)",
            "period":"October 2026 vs October 2025", "previous":previous, "current":current,
            "sourcePacketHash":hashlib.sha256(json.dumps(packet, sort_keys=True).encode()).hexdigest(),
            "sourceUrls":[s["url"] for s in packet["sources"] if "CBSA%20" in s["url"] and s["periodType"] == "month"],
            "segments":segments, "publicationStatus":"preview_only_requires_owner_review"}

def narration(story, out):
    sys.path.insert(0, str(Path.home() / "housing-hub"))
    from housing_runtime import load_environment
    load_environment()
    os.environ["LISTINGS_LOCAL_VOICE"] = "Jared-C"
    os.environ["LISTINGS_TTS_BACKEND"] = "modal"
    os.environ["LISTINGS_USE_ELEVENLABS"] = "0"
    os.environ["LISTINGS_TARGET_WPM"] = "160"
    import listings_video as lv
    if lv.LOCAL_VOICE != "Jared-C":
        raise RuntimeError("Jared-C voice was not selected")
    reference_hash = sha(lv.VOICES_DIR / "Jared-C.wav")
    for i, segment in enumerate(story["segments"]):
        wav, proof = out / f"voice-{i}.wav", out / f"voice-{i}.qa.json"
        text_hash = hashlib.sha256(segment["text"].encode()).hexdigest()
        old = json.loads(proof.read_text()) if proof.exists() else {}
        valid = wav.exists() and old.get("textHash") == text_hash and old.get("audioHash") == sha(wav) and old.get("referenceHash") == reference_hash and old.get("voice") == "Jared-C"
        if not valid:
            before = lv.TTS_STATS["modal_wall_s"]
            lv.tts(segment["text"], wav)
            missing, heard = lv._qa_check(segment["text"], wav)
            if missing > .12:
                raise RuntimeError(f"Narration {i} failed intelligibility check: {missing:.1%}")
            old = {"textHash":text_hash, "audioHash":sha(wav), "voice":"Jared-C", "backend":"modal",
                   "referenceHash":reference_hash, "missingWordFraction":missing, "heard":heard,
                   "estimatedVoiceUsd":round((lv.TTS_STATS["modal_wall_s"]-before)*2.10/3600,5)}
            save(proof, old)
        segment["duration"] = float(probe(wav)["format"]["duration"])
        segment["audio"] = str(wav)
        segment["qa"] = old
    return story

def base(story, index):
    kind = story["segments"][index]["kind"]
    dark = kind in ("hook", "contact")
    bg, fg, muted = (NAVY, CREAM, "#A5BEC5") if dark else (CREAM, NAVY, "#5B6E74")
    im = Image.new("RGB", (W,H), bg)
    d = ImageDraw.Draw(im)
    label(d,(96,58),"YOUR KC HOMES",30,fg,True)
    label(d,(1824,60),"LOCAL SIGNAL  /  01",24,muted,anchor="ra")
    d.line((96,117,1824,117),fill=muted,width=1)
    label(d,(96,951),"SOURCE  U.S. Census Bureau · Building Permits Survey",20,muted)
    label(d,(1824,951),"OCT 2026 vs OCT 2025 · KC MO–KS METRO",20,muted,anchor="ra")
    label(d,(96,996),"Jared Tolley · Your KC Homes LLC",21,fg,True)
    label(d,(96,1026),"United Real Estate Kansas City · Broker · Equal Housing Opportunity",20,fg)
    label(d,(1824,1000),"913-283-3826",28,fg,True,anchor="ra")
    label(d,(1824,1035),"Narrated with Jared's authorized voice clone",17,muted,anchor="ra")
    if kind == "hook":
        label(d,(96,164),"A BIG NUMBER. A MORE USEFUL QUESTION.",26,LIME,True)
        label(d,(96,245),"The +49.5%",142,CREAM,True)
        label(d,(96,408),"headline.",142,CREAM,True)
        label(d,(103,620),"What kind of housing is coming?",48,CREAM)
        label(d,(103,704),"Housing units authorized  /  October 2026",30,muted)
        # Architectural motif, not a photo or invented geography.
        for j, height in enumerate([180,290,380]):
            x=1400+j*135
            d.rounded_rectangle((x,690-height,x+100,690),radius=12,fill=[TEAL,"#3FABA1",LIME][j])
            for y in range(720-height,660,52):
                d.rectangle((x+24,y,x+42,y+21),fill=NAVY)
                d.rectangle((x+60,y,x+78,y+21),fill=NAVY)
    elif kind == "total":
        label(d,(96,167),"01  /  THE HEADLINE",26,TEAL,True)
        label(d,(96,226),"More units authorized",78,NAVY,True)
        label(d,(100,335),"Estimated housing units receiving permits · same month, year over year",30,muted)
        label(d,(1450,425),"+49.5%",90,TEAL,True)
        label(d,(1454,543),"+360 housing units",30,NAVY)
        label(d,(1454,594),"Not completed homes",27,muted)
    elif kind == "mix":
        label(d,(96,167),"02  /  WHAT CHANGED",26,TEAL,True)
        label(d,(96,226),"The building type matters",78,NAVY,True)
        label(d,(100,337),"Most of the net increase came from buildings with 5+ units.",32,muted)
        labels=[("Single-unit",TEAL),("2–4 units",ORANGE),("5+ units",NAVY)]
        for j,(name,color) in enumerate(labels):
            d.rounded_rectangle((110+j*470,722,134+j*470,746),radius=6,fill=color)
            label(d,(150+j*470,716),name,28,NAVY)
        label(d,(1450,444),"+320",90,NAVY,True)
        label(d,(1454,556),"of the +360 net increase",27,NAVY)
        label(d,(1454,603),"came from 5+ unit buildings",25,muted)
    elif kind == "single":
        label(d,(96,167),"03  /  THE DIFFERENCE",26,TEAL,True)
        label(d,(96,226),"Single-unit permits fell",78,NAVY,True)
        label(d,(100,335),"Estimated units in single-unit buildings · October comparison",31,muted)
        label(d,(1450,425),"−22",106,ORANGE,True)
        label(d,(1454,556),"554 → 532",38,NAVY,True)
        label(d,(1454,617),"about 4% fewer",28,muted)
    elif kind == "meaning":
        label(d,(96,167),"04  /  WHAT TO ASK",26,TEAL,True)
        label(d,(96,226),"Will it fit your move?",82,NAVY,True)
        steps=[("01","Permitted","Authorized to build"),("02","Completed","Construction finished"),("03","Available","A home you can choose")]
        for j,(num,title,sub) in enumerate(steps):
            x=96+j*584
            d.rounded_rectangle((x,380,x+548,665),radius=28,fill="white")
            label(d,(x+34,408),num,38,TEAL,True)
            label(d,(x+34,483),title,49,NAVY,True)
            label(d,(x+34,567),sub,26,muted)
        label(d,(98,728),"Home type  ·  Move-in date  ·  Total monthly cost  ·  Your drive",32,TEAL,True)
    elif kind == "contact":
        portrait=ImageOps.fit(Image.open(ROOT/"public/homes/headshot.jpg").convert("RGB"),(580,615))
        mask=Image.new("L",portrait.size,0);ImageDraw.Draw(mask).rounded_rectangle((0,0,580,615),radius=35,fill=255)
        im.paste(portrait,(1244,170),mask)
        label(d,(96,170),"LET'S MAKE THE NUMBERS PERSONAL.",26,LIME,True)
        label(d,(96,255),"Your move.",112,CREAM,True)
        label(d,(96,385),"Your timeline.",112,CREAM,True)
        label(d,(101,565),"Tell me your area and move-in date.",37,CREAM)
        d.rounded_rectangle((98,659,745,754),radius=22,fill=LIME)
        label(d,(129,680),"Call Jared  913-283-3826",36,NAVY,True)
        label(d,(788,687),"tolley.io/housing",29,CREAM)
    return im

def animated(im, story, index, t, duration):
    d=ImageDraw.Draw(im);kind=story["segments"][index]["kind"]
    reveal=1-(1-min(1,max(0,t)/1.2))**3
    prev,cur=story["previous"],story["current"]
    if kind in ("total","single","mix"):
        vals=[prev["total"],cur["total"]] if kind != "single" else [prev["unitsByBuildingSize"]["one"],cur["unitsByBuildingSize"]["one"]]
        scale=1080/max(vals)
        for j,(yr,row) in enumerate(zip(["2025","2026"],[prev,cur])):
            y=450+j*146
            label(d,(98,y+23),yr,32,NAVY,True)
            x=230
            if kind=="mix":
                nums=[row["unitsByBuildingSize"]["one"],row["unitsByBuildingSize"]["two"]+row["unitsByBuildingSize"]["threeOrFour"],row["unitsByBuildingSize"]["fiveOrMore"]]
                for num,color in zip(nums,[TEAL,ORANGE,NAVY]):
                    width=max(1,int(num*scale*reveal))
                    d.rectangle((x,y,x+width,y+88),fill=color)
                    if width>110: label(d,(x+width/2,y+43),str(num),32,CREAM,True,anchor="mm")
                    x+=width
            else:
                width=max(1,int(vals[j]*scale*reveal));color=TEAL if kind=="total" else ORANGE
                if j==0:color="#9CADA9"
                d.rounded_rectangle((230,y,230+width,y+88),radius=12,fill=color)
                label(d,(250,y+21),f"{vals[j]:,}",37,NAVY if j==0 else "white",True)
        d.line((230,710,1310,710),fill="#BAC5C0",width=2)
        if kind != "mix":
            label(d,(230,727),"0",22,"#5B6E74")
            label(d,(1310,727),f"{max(vals):,} units",22,"#5B6E74",anchor="ra")
    # Original-script captions: timed in small readable phrases, never a wall of text.
    words=story["segments"][index]["text"].split()
    chunks=[" ".join(words[k:k+7]) for k in range(0,len(words),7)]
    which=min(len(chunks)-1,int(t/max(.01,duration)*len(chunks)))
    caption=chunks[which]
    tw=d.textlength(caption,font=font(34,True))
    d.rounded_rectangle(((W-tw)/2-26,844,(W+tw)/2+26,908),radius=14,fill=NAVY)
    label(d,(W/2,873),caption,34,CREAM,True,anchor="mm")
    elapsed=sum(s["duration"] for s in story["segments"][:index])+t
    total=sum(s["duration"] for s in story["segments"])
    d.rectangle((0,1073,int(W*elapsed/total),1079),fill=TEAL)
    return im

def render(story,out):
    parts=[]
    for i,seg in enumerate(story["segments"]):
        static=base(story,i);dur=seg["duration"];frames=math.ceil(dur*FPS)
        animated(static.copy(),story,i,min(3,dur/2),dur).save(out/f"scene-{i}.png")
        target=out/f"scene-{i}.mp4"
        command=["ffmpeg","-v","error","-y","-f","rawvideo","-pix_fmt","rgb24","-s",f"{W}x{H}","-r",str(FPS),"-i","-","-i",seg["audio"],"-map","0:v","-map","1:a","-c:v","libx264","-preset","fast","-threads","3","-crf","20","-pix_fmt","yuv420p","-c:a","aac","-b:a","192k","-shortest",str(target)]
        proc=subprocess.Popen(command,stdin=subprocess.PIPE)
        try:
            for frame in range(frames):
                proc.stdin.write(animated(static.copy(),story,i,frame/FPS,dur).tobytes())
        finally:
            proc.stdin.close()
        if proc.wait()!=0: raise RuntimeError("Scene render failed")
        parts.append(target)
        print(f"Rendered scene {i+1}/{len(story['segments'])}",flush=True)
    playlist=out/"parts.txt";playlist.write_text("".join(f"file '{p}'\n" for p in parts))
    target=out/"kc-market-review.mp4"
    subprocess.run(["ffmpeg","-v","error","-y","-f","concat","-safe","0","-i",str(playlist),"-c:v","copy","-af","loudnorm=I=-16:TP=-1.5:LRA=11","-ar","48000","-ac","2","-c:a","aac","-b:a","192k","-movflags","+faststart",str(target)],check=True)
    metadata=probe(target)
    if not any(s["codec_type"]=="audio" for s in metadata["streams"]):raise RuntimeError("Narrated preview has no audio stream")
    stats=subprocess.run(["ffmpeg","-hide_banner","-i",str(target),"-af","volumedetect","-vn","-f","null","-"],capture_output=True,text=True,check=True).stderr
    mean=re.search(r"mean_volume: ([\d.\-]+) dB",stats)
    if not mean or float(mean[1]) < -35:raise RuntimeError("Narration is silent or too quiet")
    save(out/"review-manifest.json",{"status":"preview_only_not_published","video":str(target),"videoSha256":sha(target),"scriptSha256":sha(out/"script.json"),"sourceSha256":sha(out/"sources.json"),"duration":metadata["format"]["duration"],"audioMeanDb":float(mean[1]),"voice":"Jared-C","voiceEstimatedUsd":round(sum(s['qa']['estimatedVoiceUsd'] for s in story['segments']),4),"createdAt":datetime.now(timezone.utc).isoformat()})
    return target

def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--sources",type=Path,required=True)
    ap.add_argument("--out",type=Path,required=True)
    ap.add_argument("--story-only",action="store_true")
    args=ap.parse_args();args.out.mkdir(parents=True,exist_ok=True)
    packet=json.loads(args.sources.read_text());story=make_story(packet)
    save(args.out/"sources.json",packet)
    save(args.out/"script.json",story)
    if args.story_only: print(json.dumps(story,indent=2));return
    story=narration(story,args.out);save(args.out/"script.json",story)
    print(render(story,args.out))

if __name__=="__main__":main()
