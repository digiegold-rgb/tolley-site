"""Offline regression: investor research must never contact MLS Grid."""
import json
import sys
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'ops/housing/investor'))
import worker


class NoGridTests(unittest.TestCase):
    def test_full_local_run_has_no_network_even_with_token(self):
        at = datetime.now(timezone.utc).isoformat()
        p = dict(ListingId='HMSFIX', ModificationTimestamp=at, MlgCanView=True,
                 MlgCanUse=['IDX'], InternetEntireListingDisplayYN=True,
                 InternetAddressDisplayYN=True, StateOrProvince='KS', CountyOrParish='Johnson',
                 PostalCode='66061', City='Olathe', PropertyType='Residential',
                 PropertySubType='Single Family Residence', StandardStatus='Active',
                 ListPrice=250000, StreetNumber='1', StreetName='Fixture', ListOfficeName='Fixture',
                 YearBuilt=2000, HMS_TaxTotalAmount='4,200')
        profile = {'leadId': 'fixture', 'briefId': 'brief', 'researchMandate': {'eligible': True, 'criteriaHash': 'a'*64}}
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            profiles = base/'profiles.json'
            profiles.write_text(json.dumps({'profiles': [profile]}))
            with patch('sys.argv', ['worker', '--base', tmp, '--profiles-file', str(profiles), '--no-publish']), \
                 patch.dict('os.environ', {'MLS_GRID_TOKEN': 'must-not-be-used'}), \
                 patch.object(worker, 'replica', return_value=([p], {'state': 'complete', 'finishedAt': at})), \
                 patch.object(worker, 'collect', return_value={}), \
                 patch('requests.sessions.Session.request', side_effect=AssertionError('unexpected network')) as network:
                worker.main()
                network.assert_not_called()
            report = json.loads((base/'investor/fixture.json').read_text())
            self.assertEqual(report['candidates'][0]['annualTax'], 4200)

    def test_incident_pause_precedes_network(self):
        with tempfile.TemporaryDirectory() as tmp:
            state = Path(tmp)/'state'
            state.mkdir()
            (state/'API-PAUSED.json').write_text('{}')
            with patch('sys.argv', ['worker', '--base', tmp]), \
                 patch('requests.sessions.Session.request', side_effect=AssertionError('unexpected network')) as network:
                with self.assertRaisesRegex(RuntimeError, 'paused'):
                    worker.main()
                network.assert_not_called()

    def test_service_does_not_supply_grid_credential(self):
        service = (ROOT/'ops/housing/investor/investor-research.service').read_text()
        self.assertNotIn('EnvironmentFile=/home/jelly/.config/tolley-mls/grid.env', service)
        self.assertIn('UnsetEnvironment=MLS_GRID_TOKEN MLS_GRID_ENDPOINT', service)


if __name__ == '__main__':
    unittest.main()
