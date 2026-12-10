import importlib.util, json, subprocess, sqlite3, tempfile, unittest
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2]
class Adapters(unittest.TestCase):
    def test_csv_types_and_empty_values(self):
        spec=importlib.util.spec_from_file_location('normalize',ROOT/'ops/property-intelligence/normalize-file.py');mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod)
        result=mod.normalize({'parcel':'001','units':'2','residential':'true','value':''},{'parcel':{'path':'parcel'},'payload.units':{'path':'units','type':'integer'},'payload.residential':{'path':'residential','type':'boolean'},'payload.value':{'path':'value','type':'number'}})
        self.assertEqual(result,{'parcel':'001','payload':{'units':2,'residential':True,'value':None}})
        with self.assertRaises(ValueError):mod.normalize({'n':'2.5'},{'n':{'path':'n','type':'integer'}})
    def test_local_replica_ambiguity_and_no_mutation(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory);replica=root/'replica.sqlite';db=sqlite3.connect(replica);db.execute('CREATE TABLE properties(id TEXT,modified TEXT,payload TEXT)')
            base={'StateOrProvince':'MO','CountyOrParish':'Jackson','StreetName':'Main','StreetSuffix':'Street','StandardStatus':'Active','OnMarketDate':'2026-12-01'}
            for number in ['10','20','30']:db.execute('INSERT INTO properties VALUES(?,?,?)',(number,'2026-12-01T00:00:00Z',json.dumps(dict(base,StreetNumber=number))))
            db.commit();db.close();before=replica.read_bytes();cross=root/'cross.csv';cross.write_text('county,parcel,address\n29095,A,10 Main St\n29095,B,20 Main St\n29095,C,20 Main St\n')
            subprocess.run(['python3',str(ROOT/'ops/property-intelligence/mls-replica.py'),'--replica',str(replica),'--crosswalk',str(cross),'--crosswalk-db',str(root/'cross.sqlite'),'--output',str(root/'out.jsonl'),'--as-of','2026-12-09T00:00:00Z','--source-url','https://example.org/authorized-feed'],check=True,capture_output=True)
            rows=[json.loads(x) for x in (root/'out.jsonl').read_text().splitlines()]
            self.assertEqual([r['match'] for r in rows],['exact_parcel','review','review']);self.assertEqual(rows[0]['payload']['checkedAt'],'2026-12-09T00:00:00Z');self.assertEqual(before,replica.read_bytes())
if __name__=='__main__':unittest.main()
