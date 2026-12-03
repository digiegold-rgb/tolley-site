import csv
import json
import tempfile
import unittest
from datetime import datetime, timezone, timedelta
from pathlib import Path
from collect import METRICS, ROOT, collect, extract, name_key, source_url

class Releases(unittest.TestCase):
    def setUp(self):
        self.inbox=tempfile.TemporaryDirectory()
        self.addCleanup(self.inbox.cleanup)
        self.directory=Path(self.inbox.name)
        end=datetime.now(timezone.utc).date().replace(day=1)-timedelta(days=1)
        previous=end.replace(day=1)-timedelta(days=1)
        areas=json.loads((ROOT/"lib/housing-areas.json").read_text())["areas"]
        for m in METRICS:
            path=self.directory/source_url(m).rsplit("/",1)[1]
            with path.open("w") as f:
                w=csv.writer(f)
                w.writerow(["RegionID","RegionName","RegionType","State","Metro",str(previous),str(end)])
                for i,a in enumerate(areas):
                    val="" if (m=="medianDaysToPending" and i==2) else str(i+1)
                    w.writerow([str(i+1),a["name"].replace("'",""),"city",a["state"],"Kansas City, MO-KS","0",val])
    def test_coherent_snapshot_idempotent_and_suppressed_values(self):
        result=collect(self.directory)
        self.assertEqual(len(result['cities']),26)
        self.assertEqual(result['cities'][2]['medianDaysToPending'],None)
        self.assertEqual(result['cities'][2]['previous']['medianDaysToPending'],0)
        self.assertIsNone(result['sources']['activeListings']['lastModified'])
        self.assertIsNone(collect(self.directory,{k:v['sha256'] for k,v in result['sources'].items()}))
    def test_no_network_and_inconsistent_releases_are_rejected(self):
        path=self.directory/source_url("medianListPrice").rsplit("/",1)[1]
        s=path.read_text().replace("Kansas City, MO-KS","Unrelated metro")
        path.write_text(s)
        with self.assertRaises(ValueError): collect(self.directory)
        path.write_text("not a CSV release")
        with self.assertRaises(ValueError): collect(self.directory)
    def test_receipt_and_ambiguous_rows(self):
        path=self.directory/source_url("activeListings").rsplit("/",1)[1]
        path.with_suffix(".receipt.json").write_text(json.dumps({"url":source_url("activeListings"),"sha256":"wrong"}))
        with self.assertRaises(ValueError): collect(self.directory)
        text=path.read_text()
        payload=(text+text.splitlines()[1]+"\n").encode()
        with self.assertRaises(ValueError):extract(payload,{(name_key("Kansas City"),"MO")})
