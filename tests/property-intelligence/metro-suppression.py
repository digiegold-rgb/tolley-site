import importlib.util,json,tempfile,unittest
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
if __name__=='__main__':unittest.main()
