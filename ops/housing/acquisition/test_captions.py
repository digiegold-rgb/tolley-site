import unittest
from captions import build_captions
class CaptionsTest(unittest.TestCase):
    def test_channel_links_and_contact(self):
        pulse={"date":"2026-12-03","brief":{"headline":"KC update","stat_card":[],"take":"Market context","national_bullets":[],"local_bullets":[]}}
        caps=build_captions(pulse)
        for key,channel in [("linkedin","linkedin"),("bay","facebook")]:
            self.assertIn("utm_source="+channel,caps[key])
            self.assertIn("913-283-3826",caps[key])
            self.assertIn("/housing/search?",caps[key])
            self.assertIn("/housing/sell?",caps[key])
            self.assertIn("United Real Estate Kansas City",caps[key])
        self.assertIn("utm_source=youtube",caps["youtube"]["description"])
if __name__=='__main__': unittest.main()
