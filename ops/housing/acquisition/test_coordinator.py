import json
import unittest
from coordinator import validate_review

class ReviewTest(unittest.TestCase):
    def test_requires_known_unique_evidence(self):
        issues=[{'id':'mailbox'},{'id':'no_inquiries'}]
        self.assertEqual(validate_review('{"priorities":["mailbox"]}',issues),['mailbox'])
        for value in ({'priorities':['invented']},{'priorities':['mailbox','mailbox']},{'priorities':'mailbox'},{'priorities':[],'send':'now'},[] ):
            with self.assertRaises(ValueError): validate_review(json.dumps(value),issues)
if __name__=='__main__':unittest.main()
