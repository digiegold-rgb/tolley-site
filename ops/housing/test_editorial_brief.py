import copy
import json
import unittest
from pathlib import Path
from editorial_brief import make_story

class EditionEvidence(unittest.TestCase):
    def setUp(self):
        self.packet=json.loads((Path(__file__).parent/'reviews/kc-permits-2026-10/sources.json').read_text())

    def test_month_and_building_types_reconcile(self):
        story=make_story(self.packet)
        before,after=story['previous'],story['current']
        self.assertAlmostEqual((after['total']/before['total']-1)*100,49.5185694635)
        self.assertEqual(after['unitsByBuildingSize']['one']-before['unitsByBuildingSize']['one'],-22)
        self.assertEqual(after['unitsByBuildingSize']['fiveOrMore']-before['unitsByBuildingSize']['fiveOrMore'],320)
        self.assertIn('not completed homes', ' '.join(s['text'] for s in story['segments']))

    def test_revised_source_requires_reauthoring(self):
        revised=copy.deepcopy(self.packet)
        row=next(s for s in revised['sources'] if s['period']=='2026-10' and s['periodType']=='month' and 'CBSA%20' in s['url'])['rows'][0]
        row['total']+=1;row['unitsByBuildingSize']['one']+=1
        with self.assertRaisesRegex(ValueError,'new script'):make_story(revised)

    def test_ytd_cannot_substitute_for_month(self):
        self.packet['sources']=[s for s in self.packet['sources'] if not (s['period']=='2026-10' and s['periodType']=='month')]
        with self.assertRaisesRegex(ValueError,'monthly metro'):make_story(self.packet)

if __name__=='__main__':unittest.main()
