import unittest
from datetime import datetime
from publish import offer
class OfferTest(unittest.TestCase):
    def test_fixed_offers_attribution_and_stable_edition(self):
        key,buy=offer('linkedin',datetime(2026,12,8))
        self.assertEqual(key,'2026-W50-buy')
        self.assertIn('/housing/search?',buy)
        key,sell=offer('facebook',datetime(2026,12,10))
        self.assertEqual(key,'2026-W50-sell')
        self.assertIn('/housing/sell?',sell)
        self.assertIn('utm_source=facebook',sell)
        self.assertIn('913-283-3826',sell)
if __name__=='__main__':unittest.main()
