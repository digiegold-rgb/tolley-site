import importlib.util
from pathlib import Path
import unittest
from unittest.mock import patch
spec=importlib.util.spec_from_file_location('worker',Path(__file__).with_name('lead-intelligence-worker.py'))
worker=importlib.util.module_from_spec(spec);spec.loader.exec_module(worker)
class Response:
    def __init__(self,value):self.value=value
    def raise_for_status(self):pass
    def json(self):return self.value
class Session:
    def __init__(self):self.headers={};self.calls=[]
    def post(self,url,**kwargs):
        self.calls.append((url,kwargs))
        if len(self.calls)==1:return Response({'job':{'id':'fixture','leadId':'fixture-lead','input':{'name':'Fixture Seller','phone':'+18165550123','email':'fixture@example.invalid'}}})
        return Response({'saved':True})
class WorkerTest(unittest.TestCase):
    def test_exact_anchor_is_still_unconfirmed_and_date_is_utc(self):
        session=Session()
        evidence={'source':'https://example.invalid','checked_at':'2026-12-07T12:00:00+00:00','results':[{'persons':[{'name':'Fixture Seller','phone_numbers':[{'e164_format':'+18165550123'}],'emails':[{'email_address':'fixture@example.invalid'}],'age':55,'relatives':['do not retain']}]}]}
        with patch.dict(worker.os.environ,{'LEAD_SERVICE_TOKEN':'test-only'}),patch.object(worker.requests,'Session',return_value=session),patch.object(worker,'Client') as vendor:
            vendor.return_value.lookup.return_value=evidence
            self.assertEqual(worker.run()['state'],'complete')
        body=session.calls[1][1]['json']
        self.assertEqual(body['identity'],'unconfirmed')
        self.assertEqual({f['type'] for f in body['facts']},{'name','phone','email'})
        self.assertTrue(all(f['observedAt'].endswith('Z') for f in body['facts']))
    def test_provider_failure_still_posts_honest_brief(self):
        session=Session()
        with patch.dict(worker.os.environ,{'LEAD_SERVICE_TOKEN':'test-only'}),patch.object(worker.requests,'Session',return_value=session),patch.object(worker,'Client') as vendor:
            vendor.return_value.lookup.side_effect=worker.SherpaError('monthly_budget_exhausted')
            self.assertEqual(worker.run()['state'],'complete')
        self.assertEqual(session.calls[1][1]['json']['facts'],[])
        self.assertIn('budget',session.calls[1][1]['json']['unknowns'][0])
if __name__=='__main__':unittest.main()
