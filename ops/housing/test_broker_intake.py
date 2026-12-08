import importlib.util,pathlib,unittest
spec=importlib.util.spec_from_file_location('broker',pathlib.Path(__file__).with_name('broker-intake.py'));module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
class Tests(unittest.TestCase):
    sample='Possible seller lead\n> Name: Test Seller\n> Phone Number: (816) 555-0123\n> Eamil: seller@example.invalid\n> Buyer: No\n> Seller: Yes\n> Inquiry Date: 12/06/2026 19:08:30 CST\n> Comments: Please help sell my home\nClick here: https://tracking.invalid/DO-NOT-OPEN'
    def test_typo_timestamp_and_stable_key(self):
        a=module.parse_forward('marta@unitedre.net',self.sample,'message-one','2026-12-07T02:00:00Z')
        self.assertEqual(a['phone'],'+18165550123');self.assertEqual(a['inquiryAt'],'2026-12-07T01:08:30Z');self.assertEqual(a['role'],'seller');self.assertNotIn('tracking',str(a))
        self.assertEqual(a,module.parse_forward('marta@unitedre.net',self.sample,'message-one','2026-12-08T02:00:00Z'))
    def test_untrusted_sender(self):self.assertIsNone(module.parse_forward('someone@unitedre.net',self.sample,'x','2026-12-07T02:00:00Z'))
    def test_invalid_phone_keeps_valid_email(self):
        a=module.parse_forward('marta@unitedre.net',self.sample.replace('(816) 555-0123','unknown'),'x','2026-12-07T02:00:00Z');self.assertNotIn('phone',a);self.assertEqual(a['email'],'seller@example.invalid')
if __name__=='__main__':unittest.main()
