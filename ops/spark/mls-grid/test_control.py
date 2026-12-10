import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch
import control


class ControlTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.state = Path(self.tmp.name)
        self.patch = patch.object(control, 'STATE', self.state)
        self.patch.start()

    def tearDown(self):
        self.patch.stop()
        self.tmp.cleanup()

    def test_local_hold_blocks_even_control_network(self):
        control.hold('incident')
        with patch.object(control, 'Client') as client:
            with self.assertRaisesRegex(RuntimeError, 'locked'):
                control.before_request()
            client.assert_not_called()

    def test_remote_stop_and_outage_block_provider(self):
        for decision in [dict(paused=True, revision=2), OSError('offline')]:
            with self.subTest(decision=str(decision)):
                hold = self.state/'API-PAUSED.json'
                if hold.exists(): hold.unlink()
                client = Mock()
                if isinstance(decision, Exception): client.read.side_effect = decision
                else: client.read.return_value = decision
                with patch.object(control, 'Client', return_value=client), patch.object(control.requests, 'get') as provider:
                    with self.assertRaisesRegex(RuntimeError, 'blocked'):
                        control.guarded_get('https://api.mlsgrid.com/v2/Property')
                    provider.assert_not_called()
                self.assertTrue(hold.exists())
                client.close.assert_called_once()

    def test_current_allow_is_checked_each_time(self):
        client = Mock()
        client.read.side_effect = [dict(paused=False, revision=1, startAuthorized=True), dict(paused=True, revision=2)]
        with patch.object(control, 'Client', return_value=client):
            control.before_request()
            with self.assertRaises(RuntimeError): control.before_request()
        self.assertEqual(client.read.call_count, 2)

    def test_watchdog_sets_hold_before_stop_and_acknowledges(self):
        client = Mock()
        client.read.return_value = dict(paused=True, revision=3)
        units = {'fixture': {'active': 'inactive', 'enabled': 'disabled'}}
        def stopped():
            self.assertTrue((self.state/'API-PAUSED.json').exists())
            return units
        with patch.object(control, 'stop_jobs', side_effect=stopped):
            control.tick(client)
        client.acknowledge.assert_called_once_with(dict(revision=3, localPaused=True, units=units, protocol=2, phase='stopped'))

    def test_watchdog_failure_stops_without_acknowledging(self):
        client = Mock()
        client.read.side_effect = OSError('offline')
        with patch.object(control, 'stop_jobs') as stop:
            with self.assertRaises(RuntimeError): control.tick(client)
            stop.assert_called_once()
        self.assertTrue((self.state/'API-PAUSED.json').exists())
        client.acknowledge.assert_not_called()

    def test_remote_allow_never_clears_local_hold(self):
        control.hold('incident')
        client = Mock()
        client.read.return_value = dict(paused=False, revision=3)
        with patch.object(control, 'stop_jobs', return_value={}) as stop:
            self.assertTrue(control.tick(client)['paused'])
            stop.assert_called_once()
        self.assertTrue((self.state/'API-PAUSED.json').exists())


if __name__ == '__main__': unittest.main()
