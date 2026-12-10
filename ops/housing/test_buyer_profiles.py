import importlib.util,pathlib,unittest
spec=importlib.util.spec_from_file_location('sync',pathlib.Path(__file__).with_name('sync-buyer-profiles.py'));module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
class Tests(unittest.TestCase):
    def test_unqualified_investor_is_saved_without_invented_price_or_location(self):
        row={'leadId':'fixture','name':'Test','brief':{'profile':{'buyerType':'investor','propertyType':'Single-family','budget':None}}}
        result=module.merge_profiles({'buyers':[]},[row]);buyer=result['buyers'][0]
        self.assertFalse(buyer['active']);self.assertNotIn('price_max',buyer);self.assertNotIn('state',buyer);self.assertNotIn('cities',buyer)
        buyer['active']=True;buyer['price_max']=250000
        self.assertEqual(module.merge_profiles(result,[row]),result);self.assertEqual(len(result['buyers']),1)
if __name__=='__main__':unittest.main()
