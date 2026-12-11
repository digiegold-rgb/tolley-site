import importlib.util,json,tempfile,unittest
from pathlib import Path
root=Path(__file__).resolve().parents[2];spec=importlib.util.spec_from_file_location('refresh',root/'ops/property-intelligence/county-refresh.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
class Delta(unittest.TestCase):
 def test_retrieval_only_changes_and_missing_never_delete(self):
  with tempfile.TemporaryDirectory() as tmp:
   p=Path(tmp);old=[dict(recordId='a',payload={'owner':'One'},recordedAt='2025-01-01',effectiveAt='2025-01-01'),dict(recordId='b',payload={'address':'Old'},recordedAt='2025-01-01',effectiveAt='2025-01-01')]
   new=[{**old[0],'recordedAt':'2026-12-11','effectiveAt':'2026-12-11'}]
   for name,rows in [('old',old),('new',new)]: (p/name).write_text('\n'.join(map(json.dumps,rows)))
   result=m.delta(p/'old',p/'new',p/'out','2026-12-11T00:00:00Z');self.assertEqual(result['changed'],0);self.assertEqual(result['missing'],['b']);self.assertEqual((p/'out').read_text(),'')
   new[0]['payload']={'owner':'Two'};(p/'new').write_text(json.dumps(new[0]));result=m.delta(p/'old',p/'new',p/'out','2026-12-11T00:00:00Z');self.assertEqual(result['changed'],1);self.assertEqual(json.loads((p/'out').read_text())['recordedAt'],'2026-12-11T00:00:00Z')
if __name__=='__main__':unittest.main()
