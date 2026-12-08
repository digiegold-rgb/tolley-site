import importlib.util,json,sqlite3,tempfile,unittest
from pathlib import Path
from datetime import datetime,timezone
spec=importlib.util.spec_from_file_location('grid',Path(__file__).with_name('grid-research.py'));grid=importlib.util.module_from_spec(spec);spec.loader.exec_module(grid)
class GridTest(unittest.TestCase):
    def test_missing_record_is_unknown_and_stale_sync_cannot_be_ready(self):
        with tempfile.TemporaryDirectory() as d:
            base=Path(d);(base/'state').mkdir();(base/'stale').mkdir()
            stamp='2026-12-07T15:00:00Z'
            (base/'state/latest-run.json').write_text(json.dumps({'state':'complete','finishedAt':stamp}))
            (base/'stale/stale-leads-latest.json').write_text(json.dumps({'run':{'generated_at':stamp},'leads':[{'id':'missing','address':'Synthetic property','city':'Independence','groups':['OFF_MARKET_NO_SALE']},{'id':'live','address':'Synthetic active property','city':'Kansas City','groups':['STALE_ACTIVE']}]}))
            with sqlite3.connect(base/'state/listings.sqlite3') as db:
                db.execute('CREATE TABLE properties(id TEXT,payload TEXT)');db.execute('INSERT INTO properties VALUES (?,?)',('live',json.dumps({'MlgCanView':True,'StandardStatus':'Active','ListPrice':123000})))
            result=grid.snapshot(base,datetime(2026,12,7,15,5,tzinfo=timezone.utc));self.assertEqual(result['status'],'ready')
            self.assertFalse(result['candidates'][0]['present']);self.assertEqual(result['candidates'][0]['status'],'Unknown');self.assertIsNone(result['candidates'][0]['price'])
            self.assertEqual(result['candidates'][1]['status'],'Active')
            self.assertEqual(grid.snapshot(base,datetime(2026,12,7,16,tzinfo=timezone.utc))['status'],'stale')
if __name__=='__main__':unittest.main()
