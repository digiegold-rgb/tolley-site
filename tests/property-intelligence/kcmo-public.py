import importlib.util, pathlib, unittest
spec=importlib.util.spec_from_file_location('kcmo',pathlib.Path(__file__).resolve().parents[2]/'ops/property-intelligence/kcmo-public.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
class Mapping(unittest.TestCase):
 def test_parcel_and_snapshot(self):
  r=m.canonical({'apn':'JA0000123','address':'1 Example St','landusecode':1122,'own_name':'Example LLC'},'2026-12-11T00:00:00.000Z')
  self.assertEqual(r[0]['parcel'],'0000123');self.assertEqual(r[0]['county'],'29095');self.assertEqual(r[0]['payload']['units'],2)
  self.assertIsNone(r[1]['payload']['purchasedOn']);self.assertEqual(r[1]['payload']['transferType'],'snapshot');self.assertEqual(r[1]['payload']['ownerType'],'llc')
 def test_unknowns(self):
  r=m.canonical({'apn':'CL1','address':'1 Example St','landusecode':1125,'own_name':'Some Person'},'2026-12-11T00:00:00.000Z')
  self.assertIsNone(r[0]['payload']['units']);self.assertEqual(r[1]['payload']['ownerType'],'unknown')
  self.assertEqual(m.canonical({'apn':'ZZ12','address':'1 Example St'},'2026-12-11T00:00:00.000Z'),[])
if __name__=='__main__':unittest.main()
