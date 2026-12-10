import concurrent.futures
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch, MagicMock

from sherpa import Client, SherpaError, normalize, project

def query(street='100 Example St'):
    return {'property_address_lookup':{'street':street,'city':'Independence','state':'MO','zipcode':'64050'}}

def response(kind='property'):
    return {'property_results':[{'status_code':200,'property':{'apn':'example','address':{},'owners':[
        {'person':{'name':'Test Person','age':60,'date_of_birth_month_year':'1966-01',
                   'debts':{'amount':100},'relatives':[{'name':'Relative'}],
                   'emails':[{'email_address':'test@example.com'}],
                   'phone_numbers':[{'e164_format':'+18165550123','dnc_statuses':[{'is_dnc':True,'is_registered':True}]}]}}
    ]}}]}

class SherpaTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory(); self.addCleanup(self.tmp.cleanup)
        self.config=Path(self.tmp.name)/'config';self.config.mkdir()
        self.state=Path(self.tmp.name)/'state';self.calls=[]
        self.policy={'total_limit':200,'automatic_limit':150,'automatic_daily_limit':5}
        self.write_policy()
        self.client=Client(self.config,self.state,self.transport,lambda:1800000000)
        self.addCleanup(self.client.db.close)
    def write_policy(self):
        (self.config/'policy.json').write_text(json.dumps(self.policy))
    def transport(self,kind,data):
        self.calls.append(data);return response()
    def lookup(self,**kwargs):
        return self.client.lookup('property',query(),reason='Verify selected owner',**kwargs)
    def test_provider_budget_guard_survives_local_window_and_higher_header(self):
        self.client.observe_budget('1')
        self.lookup()
        self.assertEqual(self.client.status()['remaining_guarded_budget'],0)
        self.client.observe_budget('200')
        with self.assertRaisesRegex(SherpaError,'monthly_budget'):
            self.client.lookup('property',query('105 Example St'),'Another check')
        self.assertEqual(len(self.calls),1)
    def test_bad_budget_header_cannot_change_allowance(self):
        self.client.observe_budget('broken')
        self.client.observe_budget('201')
        self.assertIsNone(self.client.status()['provider_remaining_observed'])

    def test_cached_normalized_no_second_charge(self):
        self.lookup()
        x=query('  100   EXAMPLE ST ')
        self.assertTrue(self.client.lookup('property',x,'Check same owner')['cached'])
        self.assertEqual(len(self.calls),1)
        self.assertEqual(self.client.status()['reserved_attempts'],1)
    def test_total_budget_blocks_before_network(self):
        self.policy['total_limit']=1;self.write_policy();self.lookup()
        with self.assertRaisesRegex(SherpaError,'monthly_budget'):
            self.client.lookup('property',query('102 Example St'),'Second property')
        self.assertEqual(len(self.calls),1)
    def test_automation_leaves_manual_reserve(self):
        self.policy['automatic_limit']=1;self.write_policy();self.lookup(automatic=True)
        with self.assertRaisesRegex(SherpaError,'automatic_budget'):
            self.client.lookup('property',query('102 Example St'),'Second property',True)
        self.client.lookup('property',query('102 Example St'),'Owner requested check')
        self.assertEqual(len(self.calls),2)
    def test_daily_limit(self):
        self.policy['automatic_daily_limit']=1;self.write_policy();self.lookup(automatic=True)
        with self.assertRaisesRegex(SherpaError,'automatic_budget'):
            self.client.lookup('property',query('103 Example St'),'Second property',True)
    def test_external_hits_reserved(self):
        self.policy['external_hits']=200;self.write_policy()
        with self.assertRaisesRegex(SherpaError,'monthly_budget'):self.lookup()
        self.assertEqual(len(self.calls),0)
    def test_timeout_reserves_hit_and_no_repeat(self):
        def fail(*args):raise SherpaError('network_timeout')
        self.client.transport=fail
        with self.assertRaisesRegex(SherpaError,'network_timeout'):self.lookup()
        with self.assertRaisesRegex(SherpaError,'previous_attempt'):self.lookup()
        self.assertEqual(self.client.status()['reserved_attempts'],1)
    def test_bad_shape_counts_and_does_not_cache_success(self):
        self.client.transport=lambda *_:{'bad':True}
        with self.assertRaisesRegex(SherpaError,'unexpected_response'):self.lookup()
        with self.assertRaisesRegex(SherpaError,'previous_attempt'):self.lookup()
    def test_projection_strips_sensitive_fields_retains_dnc(self):
        r=self.lookup();s=json.dumps(r)
        for field in ['date_of_birth','relatives','debts','"age"']:self.assertNotIn(field,s)
        phone=r['results'][0]['property']['owners'][0]['person']['phone_numbers'][0]
        self.assertEqual(phone['dnc'],'listed')
    def test_no_match_cached(self):
        self.client.transport=lambda *_:{'property_results':[{'status_code':404}]}
        self.lookup();self.assertTrue(self.lookup()['cached'])
        self.assertEqual(self.client.status()['reserved_attempts'],1)
    def test_http_404_no_match_cached_but_generic_404_fails(self):
        (self.config/'api-key').write_text('test-only')
        response=MagicMock(status_code=404,ok=False,headers={})
        response.json.return_value={'person_results':[{'status_code':404,'persons':[]}]}
        session=MagicMock();session.put.return_value=response
        self.client.transport=self.client.send
        with patch('sherpa.requests.Session',return_value=session):
            query={'email':'buyer@example.invalid'}
            result=self.client.lookup('person',query,'Verify existing inquiry')
            self.assertEqual(result['results'][0]['status_code'],404)
            self.assertTrue(self.client.lookup('person',query,'Verify same inquiry')['cached'])
            self.assertEqual(session.put.call_count,1)
            response.json.return_value={'error':'not found'}
            with self.assertRaisesRegex(SherpaError,'provider_http_404'):
                self.client.lookup('person',{'email':'other@example.invalid'},'Verify other inquiry')

    def test_bad_input_never_charged(self):
        for kind,data in [('person',{'first_name':'Test','last_name':'Person'}),('property',{'property_address_lookup':{'street':'10 Test'}}),('phone',{'phone_number':'123'})]:
            with self.assertRaises(SherpaError):self.client.lookup(kind,data,'Verify contact')
        self.assertEqual(self.client.status()['reserved_attempts'],0)
    def test_dnc_shape(self):
        r=project('dnc',[{'number':'8165550123','dnc_status':{'is_dnc':False,'is_registered':False,'date_status':'2026-12-07'}}])
        self.assertEqual(r['results'][0]['dnc_status'],{'is_dnc':False,'is_registered':False})
    def test_details_requires_address_or_qualified_apn(self):
        for data in [{},{'city':'Kansas City'},{'apn':'123456'}]:
            with self.assertRaises(SherpaError):normalize('details',data)
        self.assertEqual(normalize('details',{'street':'10 Test St','city':'Independence','state':'MO'})['street'],'10 TEST ST')
    def test_details_projection_labels_estimates_and_strips_personal_flags(self):
        r=project('details',{'property_details_results':[{'status_code':200,'properties':[{'estimated_value':150000,'estimated_equity':50000,'pre_probate':True,'personal_lien':True}]}]})
        self.assertEqual(r['results'][0]['properties'][0]['estimated_equity'],50000)
        self.assertNotIn('pre_probate',json.dumps(r));self.assertNotIn('personal_lien',json.dumps(r))
    def test_concurrent_budget_reservation(self):
        self.policy['total_limit']=1;self.write_policy()
        def attempt(i):
            c=Client(self.config,self.state,lambda *_:response(),lambda:1800000000)
            try:c.lookup('property',query(f'{i+100} Example St'),'Concurrent check');return True
            except SherpaError:return False
            finally:c.db.close()
        with concurrent.futures.ThreadPoolExecutor(max_workers=5) as pool:
            outcomes=list(pool.map(attempt,range(5)))
        self.assertEqual(sum(outcomes),1)

if __name__=='__main__':unittest.main()
