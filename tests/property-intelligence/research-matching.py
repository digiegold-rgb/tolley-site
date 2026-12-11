import csv,importlib.util,json,sqlite3,tempfile,unittest
from pathlib import Path
root=Path(__file__).resolve().parents[2]
spec=importlib.util.spec_from_file_location('research',root/'ops/property-intelligence/replica-research.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
class Matching(unittest.TestCase):
 def test_units_ambiguity_and_private_closed_dates(self):
  with tempfile.TemporaryDirectory() as tmp:
   p=Path(tmp);db=sqlite3.connect(p/'mls.db');db.execute('CREATE TABLE properties(id TEXT,payload TEXT)')
   base=dict(MlgCanView=True,StateOrProvince='MO',CountyOrParish='Jackson',StreetNumber='10',StreetName='Main',StreetSuffix='St',StandardStatus='Closed',CloseDate='2026-01-01',ClosePrice=123456)
   db.executemany('INSERT INTO properties VALUES(?,?)',[(str(i),json.dumps({**base,**extra})) for i,extra in enumerate([{},dict(UnitNumber='2'),dict(MlgCanView=False)])]);db.commit();db.close()
   with (p/'cross.csv').open('w') as f:
    w=csv.writer(f);w.writerow(['county','parcel','address']);w.writerows([['29095','one','10 Main Street'],['29095','two','10 Main St'],['29095','unit','10 Main St 2']])
   result=m.collect(p/'mls.db',p/'cross.csv','2026-12-11T00:00:00Z');self.assertEqual(len(result['listings']),2);self.assertIsNone(result['listings'][0]['propertyId']);self.assertEqual(result['listings'][1]['propertyId'],'29095:unit');self.assertNotIn('123456',json.dumps(result))
   first=result['listings'][0]['fingerprint']
   with (p/'cross.csv').open('a') as f:f.write('29095,three,10 Main St\n')
   self.assertNotEqual(first,m.collect(p/'mls.db',p/'cross.csv','2026-12-11T00:00:00Z')['listings'][0]['fingerprint'])
if __name__=='__main__':unittest.main()
