#!/usr/bin/env python3
"""Private Heartland replica. No CRM writes, outbound messages or publication."""
import fcntl
import json
import os
import sqlite3
import time
from collections import Counter
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlencode, urlparse

import requests
from dotenv import dotenv_values
from control import before_request

BASE = Path(__file__).resolve().parent
STATE = BASE / "state"
ENDPOINT = "https://api.mlsgrid.com/v2/Property"
FIELDS = """ListingKey ListingId OriginatingSystemName StandardStatus MlgCanView MlgCanUse
ModificationTimestamp StatusChangeTimestamp ListingContractDate OnMarketDate
OffMarketDate CloseDate ListPrice OriginalListPrice ClosePrice DaysOnMarket
CumulativeDaysOnMarket City StateOrProvince PostalCode CountyOrParish
StreetNumber StreetDirPrefix StreetName StreetSuffix StreetDirSuffix UnitNumber
BedroomsTotal BathroomsFull BathroomsHalf BathroomsTotalInteger LivingArea
LivingAreaTotal AboveGradeFinishedArea PropertyType PropertySubType
Latitude Longitude ListOfficeName ListAgentFullName AttributionContact InternetEntireListingDisplayYN
InternetAddressDisplayYN""".split()
FIELDS += """YearBuilt TaxAnnualAmount HMS_TaxTotalAmount AssociationFee
AssociationFeeFrequency LeaseAmountFrequency LeaseTerm HMS_LeaseOptions Furnished""".split()
MAX_RESPONSE_BYTES = 32 * 1024 * 1024
MIN_REQUEST_INTERVAL = 1.2


def ensure_api_enabled():
    if (STATE / "API-PAUSED.json").exists():
        raise RuntimeError("MLS API is persistently paused; operator review required")


def pause_api(reason):
    save(STATE / "API-PAUSED.json", {"at": stamp(now()), "reason": reason})


def now():
    return datetime.now(timezone.utc)


def stamp(dt):
    return dt.isoformat(timespec="milliseconds").replace("+00:00", "Z")


def parse(value):
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00")).replace(tzinfo=timezone.utc)
    except (ValueError, TypeError, AttributeError):
        return None


def save(path, value):
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(value, indent=2) + "\n")
    tmp.chmod(0o600)
    tmp.replace(path)


def connect(path):
    db = sqlite3.connect(path)
    Path(path).chmod(0o600)
    db.execute("PRAGMA journal_mode=WAL")
    db.executescript("""
    CREATE TABLE IF NOT EXISTS properties (
      id TEXT PRIMARY KEY, modified TEXT NOT NULL, status TEXT,
      city TEXT, state TEXT, payload TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS properties_status ON properties(status);
    CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS usage (at REAL, bytes INTEGER);
    CREATE TABLE IF NOT EXISTS price_baselines (id TEXT PRIMARY KEY, price REAL, observed TEXT);
    CREATE TABLE IF NOT EXISTS bootstrap_seen (id TEXT PRIMARY KEY);
    """)
    for suffix in ("-wal","-shm"):
        sidecar = Path(str(path)+suffix)
        if sidecar.exists():
            sidecar.chmod(0o600)
    return db


def get(db, key, default=None):
    row = db.execute("SELECT value FROM meta WHERE key=?", (key,)).fetchone()
    return json.loads(row[0]) if row else default


def put(db, key, value):
    db.execute("INSERT OR REPLACE INTO meta VALUES (?,?)", (key, json.dumps(value)))


def apply(db, rows):
    counts = Counter()
    for p in rows:
        ident = p.get("ListingKey") or p.get("ListingId")
        modified = p.get("ModificationTimestamp")
        if not ident or not parse(modified) or p.get("OriginatingSystemName") != "hmls":
            raise RuntimeError("Malformed property identity, source, or timestamp")
        old = db.execute("SELECT modified FROM properties WHERE id=?", (ident,)).fetchone()
        if old and parse(old[0]) > parse(modified):
            counts["olderSkipped"] += 1
            continue
        if p.get("MlgCanView") is not True:
            db.execute("DELETE FROM properties WHERE id=?", (ident,))
            db.execute("DELETE FROM price_baselines WHERE id=?", (ident,))
            counts["removed"] += int(old is not None)
            continue
        clean = {k: p[k] for k in FIELDS if k in p}
        if isinstance(p.get("ListPrice"),(int,float)) and p["ListPrice"] > 0:
            db.execute("INSERT OR IGNORE INTO price_baselines VALUES (?,?,?)",(ident,p["ListPrice"],stamp(now())))
        baseline = db.execute("SELECT price,observed FROM price_baselines WHERE id=?",(ident,)).fetchone()
        if baseline:
            clean["_firstObservedPrice"],clean["_firstObservedAt"] = baseline
        db.execute("INSERT OR REPLACE INTO properties VALUES (?,?,?,?,?,?)",
                   (ident, modified, p.get("StandardStatus"), p.get("City"),
                    p.get("StateOrProvince"), json.dumps(clean)))
        counts["updated" if old else "inserted"] += 1
    return counts


def url_for(extra):
    return ENDPOINT + "?" + urlencode({"$filter": "OriginatingSystemName eq 'hmls'" + extra, "$top": 1000})


def valid_url(url, resource="Property"):
    u = urlparse(url)
    return (u.scheme == "https" and u.hostname == "api.mlsgrid.com"
            and u.port in (None, 443) and not u.username and not u.password
            and resource in ("Property", "Member", "Office")
            and u.path == "/v2/" + resource)


def fetch(db, session, url, resource="Property"):
    # Every request/retry shares this lock, including manual callers of fetch().
    # The investor worker has no MLS credential or direct request path.
    STATE.mkdir(parents=True, exist_ok=True, mode=0o700)
    with (STATE / "api.lock").open("a") as lock:
        (STATE / "api.lock").chmod(0o600)
        fcntl.flock(lock, fcntl.LOCK_EX)
        ensure_api_enabled()
        return _fetch(db, session, url, resource)


def _fetch(db, session, url, resource="Property"):
    if not valid_url(url, resource):
        raise RuntimeError("Unexpected pagination URL")
    for attempt in range(4):
        ensure_api_enabled()
        # Persistent rolling budgets include failed requests; leave room for other consumers.
        with db:
            db.execute("DELETE FROM usage WHERE at < ?", (time.time() - 86400,))
        hourly = db.execute("SELECT COUNT(*),COALESCE(SUM(bytes),0) FROM usage WHERE at>?", (time.time()-3600,)).fetchone()
        daily = db.execute("SELECT COUNT(*),COALESCE(SUM(bytes),0) FROM usage").fetchone()
        if (hourly[0] >= 3000 or hourly[1] + MAX_RESPONSE_BYTES > 1_500_000_000
                or daily[0] >= 20000 or daily[1] + MAX_RESPONSE_BYTES > 10_000_000_000):
            raise RuntimeError("Conservative API budget reached; next timer will resume")
        last = db.execute("SELECT MAX(at) FROM usage").fetchone()[0] or 0
        while time.time() - last < MIN_REQUEST_INTERVAL:
            time.sleep(MIN_REQUEST_INTERVAL - (time.time() - last))
        ensure_api_enabled()
        before_request()
        started = time.time()
        with db:
            # Reserve bytes before transmission. An interrupted/failed response
            # keeps this conservative charge instead of disappearing from usage.
            db.execute("INSERT INTO usage VALUES (?,?)", (started, MAX_RESPONSE_BYTES))
        try:
            r = session.get(url, timeout=(10, 60), allow_redirects=False, stream=True)
            try:
                if r.status_code in (401, 403, 429):
                    pause_api(f"MLS HTTP {r.status_code}; automatic retry disabled")
                    raise RuntimeError(f"MLS HTTP {r.status_code}; persistent API pause set")
                chunks = []
                received = 0
                for chunk in r.iter_content(chunk_size=65536):
                    ensure_api_enabled()
                    received += len(chunk)
                    if received > MAX_RESPONSE_BYTES:
                        pause_api("MLS response exceeded bounded download size")
                        raise RuntimeError("MLS response too large; persistent API pause set")
                    chunks.append(chunk)
                body = b"".join(chunks)
            finally:
                r.close()
        except requests.RequestException:
            if attempt == 3:
                raise RuntimeError("MLS network failure after retries") from None
            time.sleep(2 ** (attempt+1))
            continue
        with db:
            db.execute("UPDATE usage SET bytes=? WHERE at=?", (len(body), started))
        if r.status_code >= 500 and attempt < 3:
            time.sleep(2 ** (attempt+1))
            continue
        if r.status_code != 200:
            raise RuntimeError(f"MLS HTTP {r.status_code}; cursor preserved")
        try:
            data = json.loads(body)
        except ValueError:
            raise RuntimeError("MLS returned invalid JSON") from None
        if not isinstance(data.get("value"), list):
            raise RuntimeError("MLS response has no property array")
        nxt = data.get("@odata.nextLink")
        if nxt and (not valid_url(nxt, resource) or nxt == url):
            raise RuntimeError("Invalid or repeating pagination link")
        return data


def score(p, observed=None):
    observed = observed or now()
    status = p.get("StandardStatus")
    if status not in ("Active", "Expired", "Withdrawn", "Canceled") or p.get("PropertyType") != "Residential":
        return None
    if p.get("StateOrProvince") not in ("MO", "KS"):
        return None
    # Off-market rows need a recent status date, not just a recent Grid import.
    if status != "Active":
        changed = parse(p.get("StatusChangeTimestamp") or p.get("OffMarketDate"))
        if not changed or not 0 <= (observed-changed).total_seconds() <= 30*86400:
            return None
    factors = {}
    if status != "Active":
        factors["recentOffMarket"] = 30
    else:
        factors["active"] = 5
    dom = p.get("DaysOnMarket")
    contract = parse(p.get("ListingContractDate"))
    contract_age = (observed-contract).days if contract and contract <= observed else None
    # Do not invent DOM by aging a withdrawn/closed listing to today.
    if isinstance(dom, (float, int)) and dom >= 30:
        factors["daysOnMarket"] = next(n for days, n in [(180,25),(120,20),(90,15),(60,10),(30,5)] if dom >= days)
    elif dom is None and status == "Active" and contract_age is not None and contract_age >= 30:
        # Contract age includes possible off-market periods; never label it MLS DOM.
        factors["activeContractAge"] = next(n for days,n in [(180,25),(120,20),(90,15),(60,10),(30,5)] if contract_age >= days)
    price, original = p.get("ListPrice"), p.get("OriginalListPrice")
    price_reference = original if original is not None else p.get("_firstObservedPrice")
    drop = (price_reference-price)/price_reference*100 if isinstance(price,(int,float)) and isinstance(price_reference,(int,float)) and price_reference > price > 0 else 0
    if drop >= 2:
        factors["priceReduction"] = next(n for pct,n in [(15,25),(10,20),(5,15),(2,10)] if drop >= pct)
    if isinstance(price,(int,float)) and price >= 150000:
        factors["priceRange"] = 15 if price > 500000 else 10
    total = min(100,sum(factors.values()))
    if total < 25:
        return None
    return {"listingId": p.get("ListingId"), "status": status, "city": p.get("City"),
            "state":p.get("StateOrProvince"), "score":total, "factors":factors,
            "listPrice":price,"originalListPrice":original,"priceDropPct":round(drop,1),
            "priceComparisonBasis":"MLS original price" if original is not None else "first price observed by this worker",
            "firstObservedPrice":p.get("_firstObservedPrice"),"firstObservedAt":p.get("_firstObservedAt"),
            "daysOnMarket":dom,"contractAgeDays":contract_age,"contractDate":p.get("ListingContractDate"),
            "county":p.get("CountyOrParish"),"modified":p.get("ModificationTimestamp"),
            "statusChanged":p.get("StatusChangeTimestamp") or p.get("OffMarketDate"),
            "office":p.get("ListOfficeName")}


def report(db):
    statuses, cities, candidates, fields, uses = Counter(), Counter(), [], Counter(), Counter()
    for (payload,) in db.execute("SELECT payload FROM properties"):
        p = json.loads(payload)
        statuses[p.get("StandardStatus") or "Unknown"] += 1
        cities[p.get("City") or "Unknown"] += 1
        for key in ("DaysOnMarket","OriginalListPrice","ListingContractDate","StatusChangeTimestamp"):
            fields[key] += int(p.get(key) is not None)
        for use in p.get("MlgCanUse",[]):
            uses[use] += 1
        candidate = score(p)
        if candidate:
            candidates.append(candidate)
    candidates.sort(key=lambda p:(p["score"],p["modified"],p["listingId"]),reverse=True)
    complete = get(db,"bootstrap_complete",False)
    result = {"observedAt":stamp(now()),"bootstrapComplete":complete,
              "coverage":"All active listings plus records modified in the 90 days before bootstrap, then incremental changes. Not all historical sales.",
              "checkpoint":get(db,"checkpoint"), "bootstrapSince":get(db,"bootstrap_since"),
              "listings":sum(statuses.values()), "byStatus":dict(statuses),
              "fieldAvailability":dict(fields),"allowedUseLabels":dict(uses),
              "topCities":cities.most_common(20),"candidates":len(candidates),
              "candidateStatuses":dict(Counter(c["status"] for c in candidates)),
              "topCandidates":candidates[:100],
              "interpretation":"Research signals only. Contract age is time since ListingContractDate, NOT MLS days on market. Original prices and DOM may be unavailable; price tracking begins with the first local observation. Scores do not establish seller intent, off-market availability, or permission to contact. Active properties may be represented. Reverify before action."}
    save(STATE/"report.json",result)
    return result


def run():
    os.umask(0o077)
    STATE.mkdir(parents=True,exist_ok=True,mode=0o700)
    STATE.chmod(0o700)
    ensure_api_enabled()
    lock = (STATE/"worker.lock").open("a")
    (STATE/"worker.lock").chmod(0o600)
    try:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
    except BlockingIOError:
        print(json.dumps({"state":"already_running"}),flush=True)
        return
    db = connect(STATE/"listings.sqlite3")
    cfg = dotenv_values(Path.home()/".config/tolley-mls/grid.env")
    if not cfg.get("MLS_GRID_TOKEN"):
        raise RuntimeError("Dedicated MLS credential missing")
    session = requests.Session()
    session.headers.update({"Authorization":"Bearer "+cfg["MLS_GRID_TOKEN"],"Accept-Encoding":"gzip","User-Agent":"TolleyIO-Spark/1.0"})
    started = now()
    receipt = {"startedAt":stamp(started),"state":"running","pages":0,"recordsRead":0}
    save(STATE/"latest-run.json",receipt)
    try:
        # Refresh all retained records on field-schema upgrades or a >6-day outage,
        # since provider deletion tombstones disappear after seven days.
        checkpoint = parse(get(db,"checkpoint"))
        if get(db,"schema_version",0) < 3 or (not get(db,"job") and checkpoint and started-checkpoint > timedelta(days=6)):
            with db:
                put(db,"bootstrap_complete",False)
                put(db,"job",None)
                put(db,"schema_version",3)
                db.execute("DELETE FROM bootstrap_seen")
        job = get(db,"job")
        if not job:
            if not get(db,"bootstrap_complete",False):
                since = stamp(started-timedelta(days=90))
                job = {"phase":"active","url":url_for(" and StandardStatus eq 'Active' and MlgCanView eq true"),"through":stamp(started)}
                with db:
                    put(db,"bootstrap_since",since)
                    put(db,"job",job)
            else:
                checkpoint = parse(get(db,"checkpoint"))
                job = {"phase":"incremental","url":url_for(" and ModificationTimestamp gt "+stamp(checkpoint-timedelta(minutes=5))),"through":stamp(started)}
                with db:
                    put(db,"job",job)
        totals = Counter()
        while job and receipt["pages"] < 200 and (now()-started).total_seconds() < 600:
            data = fetch(db,session,job["url"])
            next_url = data.get("@odata.nextLink")
            with db:
                page_counts = apply(db,data["value"])
                totals.update(page_counts)
                if job["phase"] in ("active","recent"):
                    db.executemany("INSERT OR IGNORE INTO bootstrap_seen VALUES (?)",[(p.get("ListingKey") or p.get("ListingId"),) for p in data["value"] if p.get("MlgCanView") is True])
                if next_url:
                    job["url"] = next_url
                elif job["phase"] == "active":
                    job = {"phase":"recent","url":url_for(" and ModificationTimestamp gt "+get(db,"bootstrap_since")),"through":job["through"]}
                else:
                    if job["phase"] == "recent":
                        db.execute("DELETE FROM properties WHERE id NOT IN (SELECT id FROM bootstrap_seen)")
                        db.execute("DELETE FROM price_baselines WHERE id NOT IN (SELECT id FROM properties)")
                        db.execute("DELETE FROM bootstrap_seen")
                    put(db,"checkpoint",job["through"])
                    put(db,"bootstrap_complete",True)
                    job = None
                put(db,"job",job)
            if page_counts["removed"]:
                # Remove stale derived copies immediately, even if a later page fails.
                for name in ("report.json","gpu-brief.json"):
                    save(STATE/name,{"state":"invalidated_after_permission_removal","at":stamp(now())})
            receipt.update(pages=receipt["pages"]+1,recordsRead=receipt["recordsRead"]+len(data["value"]),counts=dict(totals),phase=job["phase"] if job else "complete")
            save(STATE/"latest-run.json",receipt)
            print(json.dumps(receipt),flush=True)
        receipt["state"] = "partial" if job else "complete"
        summary = report(db)
        receipt.update(listings=summary["listings"],candidates=summary["candidates"])
    except Exception as exc:
        receipt.update(state="error",error=str(exc) if isinstance(exc,RuntimeError) else type(exc).__name__)
        raise
    finally:
        receipt["finishedAt"] = stamp(now())
        save(STATE/"latest-run.json",receipt)
        db.close()
        lock.close()
    print(json.dumps(receipt),flush=True)



def verify_members():
    """Owner-requested roster capability audit; retain aggregate evidence only.

    Uses the listing worker's shared provider lock, budgets, pause and website
    authorization. Never writes listing records/cursors or schedules outreach.
    """
    os.umask(0o077)
    ensure_api_enabled()
    db = connect(STATE / "listings.sqlite3")
    cfg = dotenv_values(Path.home() / ".config/tolley-mls/grid.env")
    if not cfg.get("MLS_GRID_TOKEN"):
        raise RuntimeError("Dedicated MLS credential missing")
    session = requests.Session()
    session.headers.update({"Authorization": "Bearer " + cfg["MLS_GRID_TOKEN"],
                            "Accept-Encoding": "gzip", "User-Agent": "TolleyIO-Spark/1.0"})
    url = "https://api.mlsgrid.com/v2/Member?" + urlencode({
        "$filter": "OriginatingSystemName eq 'hmls' and MlgCanView eq true", "$top": 1000})
    result = {"startedAt": stamp(now()), "resource": "Member", "state": "running", "pages": 0,
              "records": 0, "recordsWithEmail": 0}
    fields, populated, statuses = Counter(), Counter(), Counter()
    emails, member_ids, seen_urls = set(), set(), set()
    try:
        while url and result["pages"] < 30:
            if url in seen_urls:
                raise RuntimeError("Repeated Member page")
            seen_urls.add(url)
            data = fetch(db, session, url, resource="Member")
            for row in data["value"]:
                if row.get("OriginatingSystemName") != "hmls" or row.get("MlgCanView") is not True:
                    continue
                result["records"] += 1
                member_ids.add(row.get("MemberKey") or row.get("MemberMlsId"))
                fields.update(row.keys())
                populated.update(k for k,v in row.items() if v is not None and v != "")
                email = str(row.get("MemberEmail") or "").strip().lower()
                if email:
                    result["recordsWithEmail"] += 1
                    emails.add(email)
                statuses[str(row.get("MemberStatus") or "Unknown")] += 1
            result["pages"] += 1
            url = data.get("@odata.nextLink")
            print(json.dumps({"memberPages":result["pages"], "memberRecords":result["records"],
                              "recordsWithEmail":result["recordsWithEmail"]}), flush=True)
        result["state"] = "partial" if url else "complete"
    except Exception as exc:
        result.update(state="error", error=str(exc) if isinstance(exc, RuntimeError) else type(exc).__name__)
        raise
    finally:
        result.update(finishedAt=stamp(now()), uniqueMemberIds=len(member_ids - {None}),
                      uniqueEmailValues=len(emails), fieldPresence=dict(fields),
                      populatedFields=dict(populated), memberStatuses=dict(statuses))
        save(STATE / "member-access-verification.json", result)
        session.close()
        db.close()
    print(json.dumps(result), flush=True)


if __name__ == "__main__":
    try:
        import sys
        if sys.argv[1:] == ["--verify-members"]:
            verify_members()
        elif sys.argv[1:]:
            raise RuntimeError("Unknown worker command")
        else:
            run()
    except Exception as exc:
        print(json.dumps({"state":"error","error":str(exc) if isinstance(exc,RuntimeError) else type(exc).__name__}),flush=True)
        raise SystemExit(1)
