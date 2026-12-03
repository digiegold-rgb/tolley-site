import tempfile
import unittest
from unittest.mock import patch,Mock
from pathlib import Path
import zernio_facebook as z
ACCOUNT='6b12016dc136378e7d109715'
PAGE='230414410149647'
def account(**overrides):
    return dict({'_id':ACCOUNT,'platform':'facebook','isActive':True,'enabled':True,'needsReconnection':False,'displayName':'Your KC Homes','profileUrl':'https://facebook.com/'+PAGE,'platformUserId':'owner:page:'+PAGE},**overrides)
def response(body):
    r=Mock();r.json.return_value=body;return r
class ZernioTest(unittest.TestCase):
    def test_exact_page_and_active_connection_required(self):
        self.assertEqual(z.validate_account([account()],ACCOUNT,PAGE)['_id'],ACCOUNT)
        for change in [{'platform':'linkedin'},{'needsReconnection':True},{'enabled':False},{'isActive':False},{'profileUrl':'https://facebook.com/other'},{'platformUserId':'owner:page:other'},{'displayName':'Another business'}]:
            with self.assertRaises(ValueError):z.validate_account([account(**change)],ACCOUNT,PAGE)
    def test_only_published_matching_platform_receipt_is_success(self):
        target={'platform':'facebook','accountId':ACCOUNT,'status':'published','platformPostUrl':'https://www.facebook.com/230414410149647/posts/123'}
        self.assertTrue(z.published_url({'platforms':[target]},ACCOUNT))
        for change in [{'status':'publishing'},{'accountId':'other'},{'platform':'linkedin'},{'platformPostUrl':'https://example.com/post'}]:self.assertIsNone(z.published_url({'platforms':[dict(target,**change)]},ACCOUNT))
    def test_pinned_target_stable_key_and_saved_receipt(self):
        post={'_id':'a'*24,'status':'published','platforms':[{'platform':'facebook','accountId':ACCOUNT,'status':'published','platformPostUrl':'https://www.facebook.com/'+PAGE+'/posts/123'}]}
        with tempfile.TemporaryDirectory() as d,patch.dict(z.os.environ,{'ZERNIO_API_KEY':'test','KC_ZERNIO_FACEBOOK_ACCOUNT_ID':ACCOUNT,'KC_FACEBOOK_PAGE_ID':PAGE}),patch.object(z.requests,'get',return_value=response({'accounts':[account()]})),patch.object(z.requests,'post',return_value=response({'post':post})) as send:
            z.prepare('seller offer','2026-W49-sell',d)();z.prepare('seller offer','2026-W49-sell',d)()
            calls=send.call_args_list
            self.assertEqual(calls[0].kwargs['headers']['Idempotency-Key'],calls[1].kwargs['headers']['Idempotency-Key'])
            self.assertEqual(calls[0].kwargs['json']['platforms'],[{'platform':'facebook','accountId':ACCOUNT}])
            self.assertTrue((Path(d)/'zernio-2026-W49-sell-facebook.json').is_file())
if __name__=='__main__':unittest.main()
