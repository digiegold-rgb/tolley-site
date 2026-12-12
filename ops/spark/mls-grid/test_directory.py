import unittest,tempfile,json
from pathlib import Path
import worker,directory
class DirectoryTests(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory();self.db=worker.connect(Path(self.tmp.name)/'d.sqlite')
  for t in ('directory','staging'): self.db.execute(f'CREATE TABLE {t}(resource TEXT,id TEXT,payload TEXT,PRIMARY KEY(resource,id))')
  self.row={'MemberKey':'1','MemberEmail':'old@example.test','MemberStatus':'Active','OriginatingSystemName':'hmls','MlgCanView':True,'ModificationTimestamp':'2026-12-12T01:00:00Z','PrivateRemarks':'exclude'}
 def tearDown(self):self.db.close();self.tmp.cleanup()
 def test_update_shared_email_and_missing_fields(self):
  directory.apply(self.db,'Member',[self.row,dict(self.row,MemberKey='2')])
  directory.apply(self.db,'Member',[dict(self.row,MemberEmail='new@example.test',ModificationTimestamp='2026-12-12T02:00:00Z')])
  directory.apply(self.db,'Member',[self.row])
  rows=[json.loads(p) for p, in self.db.execute('SELECT payload FROM directory ORDER BY id')]
  self.assertEqual(len(rows),2);self.assertEqual(rows[0]['MemberEmail'],'new@example.test');self.assertIsNone(rows[0]['MemberStateLicense']);self.assertNotIn('PrivateRemarks',rows[0])
 def test_revocation_removes_staged_and_current(self):
  directory.apply(self.db,'Member',[self.row]);directory.apply(self.db,'Member',[self.row],'staging')
  directory.apply(self.db,'Member',[dict(self.row,MlgCanView=False)])
  for t in ('directory','staging'):self.assertEqual(self.db.execute(f'SELECT count(*) FROM {t}').fetchone()[0],0)
 def test_wrong_source_rejected(self):
  with self.assertRaises(RuntimeError):directory.apply(self.db,'Member',[dict(self.row,OriginatingSystemName='wrong')])
if __name__=='__main__':unittest.main()
