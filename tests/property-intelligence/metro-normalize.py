import importlib.util,json,tempfile,unittest
from pathlib import Path
spec=importlib.util.spec_from_file_location('metro',Path(__file__).resolve().parents[2]/'ops/property-intelligence/metro-normalize.py')
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
class MetroTests(unittest.TestCase):
 def test_clay_identity(self):
  self.assertEqual(m.key('29047','0920400010060001'),m.key('29047','09-204-00-01-006.00'))
  self.assertNotEqual(m.key('29095','0920400010060001'),m.key('29047','0920400010060001'))
 def test_unassigned_is_not_house(self):
  self.assertFalse(m.is_address('NO ADDRESS ASSIGNED BY COUNTY'))
  self.assertFalse(m.is_address(''))
  self.assertFalse(m.is_address('00000 PFLUMM RD'))
  self.assertTrue(m.is_address('929 E WALNUT ST'))
 def test_concave_polygon_uses_interior(self):
  geom={'rings':[[[0,0],[4,0],[4,1],[1,1],[1,4],[0,4],[0,0]]]}
  self.assertTrue(m.Polygon(geom['rings'][0]).contains(m.point(geom)))
 def test_preserves_leading_zeroes(self):
  self.assertEqual(m.key('29095','01-800-03-01-00-0-00-000'),'01800030100000000')
  self.assertEqual(m.key('20091','QP-1234-0012'),'QP12340012')
 def test_reconciled_merge_preserves_dates_and_existing_ids(self):
  with tempfile.TemporaryDirectory() as tmp:
   root=Path(tmp);baseline=root/'baseline.jsonl'
   baseline.write_text(json.dumps({'county':'29047','parcel':'0920400010060001','recordedAt':'2026-12-11T00:00:00.000Z','payload':{'kind':'inventory','address':'13200 N US 169 HWY','lat':39.2,'lng':-94.5,'units':1,'residential':True}})+'\n')
   geom={'rings':[[[-94.6,39.1],[-94.4,39.1],[-94.4,39.3],[-94.6,39.3],[-94.6,39.1]]]}
   (root/'marc-counties.json').write_text(json.dumps({'features':[{'attributes':{'FIPS':'29047'},'geometry':geom}]}))
   def write(name,rows):
    d=root/name;d.mkdir();(d/'receipt.json').write_text(json.dumps({'reconciled':True,'sourceCount':len(rows),'observedAt':'2026-12-11T00:00:00.000Z','source':'https://example.gov/'+name}))
    (d/'page-000000000.json').write_text(json.dumps({'features':[{'attributes':a,'geometry':geom} for a in rows]}))
   write('marc-regional-parcels',[{'OBJECTID':1,'ParcelID':'09204000100600','SitusAddress':'13200 N US 169 HWY','EX_LandUse':'SF','DataDate':1758585600000},{'OBJECTID':2,'ParcelID':'09204000100700','SitusAddress':'2 MAIN ST','EX_LandUse':'SF','DataDate':1758585600000}])
   write('clay-parcels',[{'objectid':1,'parcel_id':'09204000100700','situs_num':'2','situs_st_name':'MAIN','situs_street_sufix':'ST','current_owner':'Example LLC'},{'objectid':2,'parcel_id':'09204000100800'}])
   write('jackson-assessor-stable',[{'property_id':1,'parcel_number':'01-800-03-01-00-0-00-000','situs_address':'NO ADDRESS ASSIGNED BY COUNTY'}])
   write('leavenworth-parcels',[{'OBJECTID':1,'PID':'0283302001002000','PARCELNUM':'2','SiteAddr':'3 MAIN ST, Leavenworth, KS','Secured':'False'}])
   m.main(root,baseline)
   rows=[json.loads(x) for x in (root/'canonical.jsonl').read_text().splitlines()]
   inventory=[x for x in rows if x['payload']['kind']=='inventory'];owners=[x for x in rows if x['payload']['kind']=='ownership']
   self.assertEqual(len(inventory),2)
   self.assertFalse(any(x['parcel']=='09204000100600' for x in rows))
   self.assertEqual(next(x for x in inventory if x['county']=='29047')['recordedAt'],'2025-09-23T00:00:00.000Z')
   self.assertEqual(owners[0]['recordedAt'],'2026-12-11T00:00:00.000Z')
   self.assertEqual(owners[0]['payload']['transferType'],'snapshot')
   self.assertIsNone(owners[0]['payload']['price'])
   lv=next(x for x in inventory if x['county']=='20103')
   self.assertEqual(lv['parcel'],'0283302001002000');self.assertEqual(lv['payload']['address'],'3 MAIN ST')
   report=json.loads((root/'normalization-receipt.json').read_text());self.assertEqual(report['rawRows'],6);self.assertEqual(report['newParcels'],2)
if __name__=='__main__':unittest.main()
