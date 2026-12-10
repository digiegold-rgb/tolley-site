import json
import tempfile
import unittest
from pathlib import Path
from datetime import datetime, timezone
from worker import apply, connect, get, put, score, valid_url


class WorkerTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.db = connect(Path(self.tmp.name)/"test.sqlite")
        self.p = dict(ListingKey="a",ListingId="HMS1",OriginatingSystemName="hmls",
                      ModificationTimestamp="2026-12-02T00:00:00Z",MlgCanView=True,
                      StandardStatus="Active",PropertyType="Residential",StateOrProvince="MO",
                      ListPrice=250000,OriginalListPrice=300000,DaysOnMarket=90,
                      PrivateRemarks="never retain",OwnerPhone="never retain")

    def tearDown(self):
        self.db.close()
        self.tmp.cleanup()

    def test_repeat_and_revoke(self):
        with self.db:
            apply(self.db,[self.p,self.p])
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM properties").fetchone()[0],1)
        payload=json.loads(self.db.execute("SELECT payload FROM properties").fetchone()[0])
        self.assertNotIn("PrivateRemarks",payload)
        self.assertNotIn("OwnerPhone",payload)
        with self.db:
            apply(self.db,[dict(self.p,MlgCanView=False)])
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM properties").fetchone()[0],0)

    def test_page_and_cursor_rollback_together(self):
        with self.assertRaises(RuntimeError):
            with self.db:
                apply(self.db,[self.p])
                put(self.db,"job",{"url":"next"})
                apply(self.db,[dict(self.p,ListingKey=None,ListingId=None)])
        self.assertIsNone(get(self.db,"job"))
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM properties").fetchone()[0],0)

    def test_older_cannot_overwrite(self):
        with self.db:
            apply(self.db,[self.p,dict(self.p,ModificationTimestamp="2026-11-01T00:00:00Z",ListPrice=1)])
        self.assertEqual(json.loads(self.db.execute("SELECT payload FROM properties").fetchone()[0])["ListPrice"],250000)

    def test_price_baseline_survives_updates_but_not_revocation(self):
        with self.db:
            apply(self.db,[self.p,dict(self.p,ListPrice=200000)])
        p=json.loads(self.db.execute("SELECT payload FROM properties").fetchone()[0])
        self.assertEqual(p["_firstObservedPrice"],250000)
        with self.db:
            apply(self.db,[dict(self.p,MlgCanView=False)])
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM price_baselines").fetchone()[0],0)

    def test_score_filters_old_offmarket_and_closed(self):
        today=datetime(2026,12,2,tzinfo=timezone.utc)
        self.assertIsNotNone(score(self.p,today))
        self.assertIsNone(score(dict(self.p,StandardStatus="Closed"),today))
        self.assertIsNone(score(dict(self.p,StandardStatus="Expired",OffMarketDate="2020-01-01"),today))
        self.assertIsNone(score(dict(self.p,StandardStatus="Expired"),today))
        self.assertIsNotNone(score(dict(self.p,StandardStatus="Expired",OffMarketDate="2026-12-01"),today))

    def test_pagination_origin(self):
        self.assertTrue(valid_url("https://api.mlsgrid.com/v2/Property?$skip=1000"))
        for url in ["http://api.mlsgrid.com/v2/Property","https://evil.com/v2/Property","https://api.mlsgrid.com:444/v2/Property","https://user@api.mlsgrid.com/v2/Property"]:
            self.assertFalse(valid_url(url))

    def test_contract_age_is_not_dom_and_observed_price_is_not_original(self):
        p=dict(self.p,DaysOnMarket=None,OriginalListPrice=None,ListingContractDate="2026-06-01",_firstObservedPrice=300000)
        result=score(p,datetime(2026,12,2,tzinfo=timezone.utc))
        self.assertIsNone(result["daysOnMarket"])
        self.assertIsNone(result["originalListPrice"])
        self.assertGreater(result["contractAgeDays"],180)
        self.assertIn("activeContractAge",result["factors"])
        self.assertEqual(result["priceComparisonBasis"],"first price observed by this worker")


if __name__ == "__main__":
    unittest.main()
