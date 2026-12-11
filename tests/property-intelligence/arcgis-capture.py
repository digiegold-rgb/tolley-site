import importlib.util,json,tempfile,unittest
from pathlib import Path
from unittest.mock import patch
spec=importlib.util.spec_from_file_location('capture',Path(__file__).resolve().parents[2]/'ops/property-intelligence/arcgis-capture.py')
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
class Response:
 status_code=200
 def __init__(self,data):self.data=data;self.content=json.dumps(data).encode()
 def raise_for_status(self):pass
 def json(self):return self.data
class Session:
 def __init__(self,duplicate=False,changing=False):self.duplicate=duplicate;self.changing=changing;self.counts=0
 def get(self,url,params,**kwargs):
  if not url.endswith('/query'):return Response({'maxRecordCount':2,'fields':[{'name':'OID','type':'esriFieldTypeOID'}]})
  if params.get('returnCountOnly'):
   self.counts+=1;return Response({'count':5 if self.changing and self.counts>1 else 4})
  offset=params['resultOffset'];ids=[offset+1,offset+2]
  if self.duplicate and offset:ids=[1,4]
  return Response({'features':[{'attributes':{'OID':i,'property_id':i+100}} for i in ids]})
class CaptureTests(unittest.TestCase):
 def run_capture(self,root,session,**config):
  with patch.object(m.requests,'Session',return_value=session),patch.object(m.time,'sleep'):
   return m.capture({'id':'test','url':'https://example.gov/parcels',**config},root)
 def test_stable_business_identity_and_resume(self):
  with tempfile.TemporaryDirectory() as root:
   result=self.run_capture(root,Session(),identityField='property_id');self.assertEqual(result['uniqueObjectIds'],4)
   self.assertEqual(self.run_capture(root,None,identityField='property_id'),result)
 def test_duplicate_page_cannot_publish_receipt(self):
  with tempfile.TemporaryDirectory() as root:
   with self.assertRaises(ValueError):self.run_capture(root,Session(duplicate=True))
   self.assertFalse((Path(root)/'receipt.json').exists())
 def test_count_change_cannot_publish_receipt(self):
  with tempfile.TemporaryDirectory() as root:
   with self.assertRaises(ValueError):self.run_capture(root,Session(changing=True))
   self.assertFalse((Path(root)/'receipt.json').exists())
if __name__=='__main__':unittest.main()
