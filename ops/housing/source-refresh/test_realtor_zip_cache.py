import csv
import hashlib
import io
import json
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch
import market_pulse as pulse

class CsvResponse(io.BytesIO):
    headers = {"Last-Modified":"Thu, 03 Dec 2026 02:00:00 GMT","ETag":"test-etag"}
    def geturl(self):
        return pulse.REALTOR_ZIP_URL

class ZipCache(unittest.TestCase):
    def setUp(self):
        self.clock = datetime(2026,12,3,10,tzinfo=timezone.utc)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root=Path(self.tmp.name)
        cache=patch.object(pulse,"CACHE",self.root)
        cache.start(); self.addCleanup(cache.stop)
        outer=self
        class Clock(datetime):
            @classmethod
            def now(cls,tz=None): return outer.clock
        clock=patch.object(pulse,"datetime",Clock)
        clock.start(); self.addCleanup(clock.stop)
    def fixture(self, month="202611",flag="0",count=3):
        buf=io.StringIO()
        w=csv.DictWriter(buf,fieldnames=["month_date_yyyymm","postal_code","quality_flag",*pulse.REALTOR_KEEP])
        w.writeheader()
        for zipcode in pulse.ZIPS[:count]:
            w.writerow(dict(month_date_yyyymm=month,postal_code=zipcode,quality_flag=flag,**{k:'1.0' for k in pulse.REALTOR_KEEP}))
        return buf.getvalue().encode()
    def test_cache_recency_provenance_and_fallback(self):
        now=self.clock
        content=self.fixture()
        with patch.object(pulse,'http_get',return_value=CsvResponse(content)):
            first=pulse.fetch_realtor_zip()
        self.assertEqual(first['sourceSha256'],hashlib.sha256(content).hexdigest())
        self.assertEqual(first['fetchedAt'],now.isoformat())
        self.assertEqual(first['zips']['64055']['quality_flag'],0)
        with patch.object(pulse,'http_get',side_effect=TimeoutError()) as network:
            self.assertEqual(pulse.fetch_realtor_zip()['freshness'],'cached')
            network.assert_not_called()
            self.clock=now+timedelta(hours=18)
            old=pulse.fetch_realtor_zip()
            self.assertEqual(old['freshness'],'stale-fallback')
            self.assertEqual(old['fetchedAt'],first['fetchedAt'])
            self.clock=now+timedelta(days=4)
            self.assertIsNone(pulse.fetch_realtor_zip())
    def test_flagged_partial_outdated_and_legacy_cache_rejected(self):
        (self.root/'realtor_zip_2026-11.json').write_text(json.dumps({'as_of':'2026-11','zips':{}}))
        for data in (self.fixture(flag='1'),self.fixture(count=2),self.fixture(month='202607')):
            with patch.object(pulse,'http_get',return_value=CsvResponse(data)):
                self.assertIsNone(pulse.fetch_realtor_zip())
    def test_new_calendar_month_refreshes_even_within_24h(self):
        self.clock=datetime(2026,11,30,23,tzinfo=timezone.utc)
        with patch.object(pulse,'http_get',return_value=CsvResponse(self.fixture(month='202610'))):
            self.assertEqual(pulse.fetch_realtor_zip()['as_of'],'2026-10')
        self.clock+=timedelta(hours=2)
        with patch.object(pulse,'http_get',return_value=CsvResponse(self.fixture())):
            self.assertEqual(pulse.fetch_realtor_zip()['as_of'],'2026-11')
