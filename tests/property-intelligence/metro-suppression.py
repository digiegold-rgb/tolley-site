import importlib.util,json,tempfile,unittest,sqlite3
from pathlib import Path
from unittest.mock import patch
from datetime import datetime,timezone
spec=importlib.util.spec_from_file_location('sync',Path(__file__).resolve().parents[2]/'ops/property-intelligence/sync-public.py')
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
class SuppressionTests(unittest.TestCase):
 def test_new_inventory_rematches_unchanged_replica_once(self):
  with tempfile.TemporaryDirectory() as tmp:
   root=Path(tmp);(root/'deliveries').mkdir();baseline=root/'baseline';baseline.mkdir()
   now=datetime.now(timezone.utc);checked=now.isoformat();state={'baseline':str(baseline),'baselineCheckedAt':checked,'permitDay':now.date().isoformat(),'mlsCheckedAt':checked,'crosswalkRevision':'older','mlsInventoryRevision':'older'}
   (root/'public-sync.json').write_text(json.dumps(state));(root/'metro-baseline.json').write_text(json.dumps({'canonicalSha256':'new-inventory'}))
   calls=[];load=m.load
   def read(path):return {'state':'complete','finishedAt':checked} if str(path)=='/home/jelly/mls-grid/state/latest-run.json' else load(path)
   def run(args):
    calls.append(args)
    if 'crosswalk' in args:Path(args[-1]).write_text('county,parcel,address\n')
   with patch.object(m,'ROOT',root),patch.object(m,'load',side_effect=read),patch.object(m,'run',side_effect=run):
    m.main();self.assertEqual(sum('exclusions' in a for a in calls),1);self.assertEqual(sum('crosswalk' in a for a in calls),1)
    calls.clear();m.main();self.assertEqual(sum('exclusions' in a for a in calls),0);self.assertEqual(sum('crosswalk' in a for a in calls),0)
 def test_regional_ambiguity_preserves_independent_city_match(self):
  spec=importlib.util.spec_from_file_location('exclusions',Path(__file__).resolve().parents[2]/'ops/property-intelligence/replica-exclusions.py')
  e=importlib.util.module_from_spec(spec);spec.loader.exec_module(e)
  with tempfile.TemporaryDirectory() as tmp:
   root=Path(tmp);replica=root/'replica.sqlite';db=sqlite3.connect(replica);db.execute('CREATE TABLE properties(payload TEXT)')
   db.execute('INSERT INTO properties VALUES(?)',(json.dumps({'MlgCanView':True,'StandardStatus':'Active','StateOrProvince':'MO','CountyOrParish':'Jackson','StreetNumber':'10','StreetName':'Main','StreetSuffix':'St'}),));db.commit();db.close()
   full=root/'full.csv';city=root/'city.csv';full.write_text('county,parcel,address\n29095,A,10 Main St\n29095,B,10 Main St\n');city.write_text('county,parcel,address\n29095,A,10 Main St\n')
   before=replica.read_bytes();result=e.collect(replica,full,'2026-12-11T00:00:00Z',city)
   self.assertEqual(result['propertyIds'],['29095:A']);self.assertEqual(result['review'],1);self.assertEqual(replica.read_bytes(),before)
   self.assertEqual(e.collect(replica,full,'2026-12-11T00:00:00Z')['propertyIds'],[])
if __name__=='__main__':unittest.main()
