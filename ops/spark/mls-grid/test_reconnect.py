import json
import time
import unittest
from unittest.mock import Mock, patch

import requests
import control
import test_start


class ReconnectTests(unittest.TestCase):
    setUp = test_start.StartTests.setUp
    tearDown = test_start.StartTests.tearDown
    started_calls = test_start.StartTests.started_calls
    finish = test_start.StartTests.finish
    def running(self):
        control.tick(self.client)
        self.finish()
        control.tick(self.client)

    def outage(self):
        self.client.read.side_effect = control.ControlUnavailable('ReadTimeout')
        self.assertTrue(control.tick(self.client)['waiting'])
        self.client.read.side_effect = lambda: dict(self.value)
        self.assertFalse((self.state / 'API-PAUSED.json').exists())
        self.assertTrue(all(self.units[n]['enabled'] == 'disabled' for n in control.TIMERS))

    def cooldown_done(self):
        path = self.state / 'CONTROL-WAIT.json'
        value = json.loads(path.read_text())
        value['retryAt'] = time.time() - 1
        path.write_text(json.dumps(value))

    def test_outage_reconnects_same_authorization_only_after_successful_sync(self):
        self.running()
        self.outage()
        control.tick(self.client)
        self.assertEqual(len(self.started_calls()), 1)
        self.assertEqual(self.client.acknowledge.call_args.args[0]['phase'], 'waiting')
        self.assertFalse(self.client.acknowledge.call_args.args[0]['localPaused'])
        self.cooldown_done()
        # Expiry limits new Start consumption, not reconnecting an existing Start.
        self.value['startExpiresAt'] = '2000-01-01T00:00:00Z'
        control.tick(self.client)
        self.assertEqual(len(self.started_calls()), 2)
        self.assertTrue(all(self.units[n]['enabled'] == 'disabled' for n in control.TIMERS))
        self.finish()
        control.tick(self.client)
        self.assertEqual(control.read_attempt()['phase'], 'running')
        self.assertTrue(all(self.units[n]['enabled'] == 'enabled' for n in control.START_TIMERS))

    def test_stop_during_outage_wins(self):
        self.running(); self.outage(); self.cooldown_done()
        self.value.update(paused=True, revision=11, startAuthorized=False)
        control.tick(self.client)
        self.assertTrue((self.state / 'API-PAUSED.json').exists())
        self.assertEqual(len(self.started_calls()), 1)
        self.assertTrue(self.client.acknowledge.call_args.args[0]['localPaused'])

    def test_stop_between_recovery_checks_wins(self):
        self.running(); self.outage(); self.cooldown_done()
        self.client.read.side_effect = [self.value, dict(paused=True, revision=11)]
        control.tick(self.client)
        self.assertTrue((self.state / 'API-PAUSED.json').exists())
        self.assertEqual(len(self.started_calls()), 1)

    def test_provider_hold_cannot_be_cleared_by_reconnect_or_restart(self):
        self.running(); self.outage(); self.cooldown_done()
        control.hold('MLS HTTP 429; automatic retry disabled')
        control.tick(self.client)
        control.tick(self.client)
        self.assertEqual(len(self.started_calls()), 1)
        self.assertIn('429', (self.state / 'API-PAUSED.json').read_text())

    def test_request_guard_blocks_network_without_latching_transient_error(self):
        self.running()
        self.client.read.side_effect = control.ControlUnavailable('website_http_503')
        with patch.object(control, 'Client', return_value=self.client), patch.object(control.requests, 'get') as provider:
            with self.assertRaises(control.ControlUnavailable):
                control.guarded_get('https://api.mlsgrid.com/v2/Property')
            provider.assert_not_called()
        self.assertFalse((self.state / 'API-PAUSED.json').exists())
        self.assertTrue((self.state / 'CONTROL-WAIT.json').exists())
        with patch.object(control, 'Client') as client:
            with self.assertRaises(control.ControlUnavailable): control.before_request()
            client.assert_not_called()

    def test_heartbeat_failure_is_temporary(self):
        self.running()
        self.client.acknowledge.side_effect = control.ControlUnavailable('website_http_502')
        self.assertTrue(control.tick(self.client)['waiting'])
        self.assertFalse((self.state / 'API-PAUSED.json').exists())

    def test_outage_during_start_can_resume(self):
        self.client.read.side_effect = [self.value, self.value, control.ControlUnavailable('ReadTimeout')]
        self.assertTrue(control.tick(self.client)['waiting'])
        self.client.read.side_effect = lambda: dict(self.value)
        self.assertEqual(len(self.started_calls()), 0)
        self.cooldown_done(); control.tick(self.client)
        self.assertEqual(len(self.started_calls()), 1)

    def test_repeated_outage_does_not_send_provider_requests(self):
        self.running()
        self.client.read.side_effect = control.ControlUnavailable('ReadTimeout')
        for _ in range(5): control.tick(self.client)
        self.assertEqual(len(self.started_calls()), 1)
        self.assertFalse((self.state / 'API-PAUSED.json').exists())

    def test_client_classifies_only_transport_and_retryable_website_errors(self):
        client = control.Client.__new__(control.Client)
        client.session = Mock()
        for code in (408, 425, 429, 500, 502, 503, 504):
            response = Mock(status_code=code)
            client.session.request.return_value = response
            with self.assertRaises(control.ControlUnavailable): client.read()
            response.close.assert_called_once()
        for error in (requests.ReadTimeout(), requests.ConnectionError()):
            client.session.request.side_effect = error
            with self.assertRaises(control.ControlUnavailable): client.read()
        client.session.request.side_effect = None
        for code in (401, 403):
            response = Mock(status_code=code)
            response.raise_for_status.side_effect = requests.HTTPError()
            client.session.request.return_value = response
            with self.assertRaises(requests.HTTPError): client.read()
        response = Mock(status_code=200)
        response.json.return_value = {'paused': 'false', 'revision': 10}
        client.session.request.return_value = response
        with self.assertRaises(ValueError): client.read()
