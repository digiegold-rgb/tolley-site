"""Build a small city-level market comparison from Zillow Research's monthly aggregate CSVs."""
import argparse
import calendar
import csv
import hashlib
import io
import json
import re
from email.utils import parsedate_to_datetime
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
BASE = "https://files.zillowstatic.com/research/public_csvs"
METRICS = {"medianListPrice":"mlp", "activeListings":"invt_fs", "medianDaysToPending":"med_doz_pending"}
LIMIT = 32 * 1024 * 1024

def source_url(metric):
    folder = METRICS[metric]
    return f"{BASE}/{folder}/City_{folder}_uc_sfrcondo_month.csv"

def name_key(name):
    return name.replace("'", "").replace("’", "").strip().casefold()

def source_file(metric, directory):
    url = source_url(metric)
    data_path = directory / url.rsplit("/",1)[1]
    with data_path.open("rb") as source:
        payload = source.read(LIMIT+1)
    if not payload or len(payload)>LIMIT:
        raise ValueError("Empty or oversized source file")
    digest = hashlib.sha256(payload).hexdigest()
    # Optional transfer receipt. A local filesystem timestamp cannot establish
    # when the publisher updated a source.
    modified, etag = None, None
    receipt = data_path.with_suffix(".receipt.json")
    if receipt.exists():
        meta=json.loads(receipt.read_text())
        if meta["url"]!=url or meta["sha256"]!=digest:raise ValueError("Source receipt mismatch")
        modified=meta.get("lastModified")
        if modified:parsedate_to_datetime(modified)
        etag=meta.get("etag")
    return payload, {"url":url,"lastModified":modified,"etag":etag,"sha256":digest}

def value(row, column):
    text=(row.get(column) or "").strip()
    if not text: return None
    if not re.fullmatch(r"\d+(?:\.0+)?",text):
        raise ValueError("Expected a nonnegative whole-unit count, price or duration")
    return int(text.split(".")[0])

def extract(payload, targets):
    reader=csv.DictReader(io.StringIO(payload.decode("utf-8-sig")))
    header=reader.fieldnames or []
    if not {"RegionID","RegionName","RegionType","State","Metro"}.issubset(header): raise ValueError("Unexpected geography columns")
    dates=sorted(date.fromisoformat(col) for col in header if re.fullmatch(r"\d{4}-\d{2}-\d{2}",col))
    if len(dates)<2: raise ValueError("Expected consecutive reporting months")
    prior, current=dates[-2:]
    if current.day!=calendar.monthrange(current.year,current.month)[1] or prior != current.replace(day=1)-timedelta(days=1):
        raise ValueError("Expected consecutive month-end observations")
    selected={}
    for row in reader:
        key=(name_key(row["RegionName"]),row["State"])
        if row["RegionType"]!="city" or row["Metro"]!="Kansas City, MO-KS" or key not in targets:continue
        if key in selected: raise ValueError("Ambiguous city row")
        selected[key]=(row["RegionID"],value(row,current.isoformat()),value(row,prior.isoformat()))
    if not any(r[1] is not None for r in selected.values()):
        raise ValueError("No usable city measurements in source")
    return current, selected

def collect(directory, previous_hashes=None):
    areas=json.loads((ROOT/"lib/housing-areas.json").read_text())["areas"]
    targets={(name_key(a["name"]),a["state"]) for a in areas}
    with ThreadPoolExecutor(max_workers=3) as pool:
        files=list(pool.map(lambda k:source_file(k,directory),METRICS))
    if previous_hashes and all(meta["sha256"]==previous_hashes.get(k) for k,(_,meta) in zip(METRICS,files)):
        return None
    sources={}
    slices={}
    periods=set()
    for metric,(payload,meta) in zip(METRICS,files):
        end,slices[metric]=extract(payload,targets)
        periods.add(end)
        sources[metric]=meta
    if len(periods)!=1: raise ValueError("Source releases have different reporting months")
    end=periods.pop()
    now=datetime.now(timezone.utc)
    if not timedelta(0)<=now.date()-end<=timedelta(days=85):raise ValueError("Latest publication outside supported age")
    cities=[]
    for area in areas:
        key=(name_key(area["name"]),area["state"])
        city={"city":area["name"],"state":area["state"],"regionId":None,"previous":{}}
        for metric in METRICS:
            identifier,current,previous=slices[metric].get(key,(None,None,None))
            if identifier and city["regionId"] and city["regionId"]!=identifier:raise ValueError("Conflicting Zillow city IDs")
            if identifier:city["regionId"]=identifier
            city[metric]=current
            city["previous"][metric]=previous
        if all(city[m] is None for m in METRICS):raise ValueError("City has no verified measures: "+area["name"])
        cities.append(city)
    return {"periodStart":end.replace(day=1).isoformat(),"periodEnd":end.isoformat(),
            "fetchedAt":now.isoformat(),"sources":sources,"cities":cities}

if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--input-dir",type=Path,required=True)
    parser.add_argument("--previous-hashes",default="{}")
    args=parser.parse_args()
    print(json.dumps(collect(args.input_dir,json.loads(args.previous_hashes)),indent=2))
