import json
import subprocess
import tempfile
import time
import unittest
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import Mock, patch
import control


class StartTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.state = Path(self.tmp.name)
        self.patch = patch.object(control, 'STATE', self.state)
        self.patch.start()
        self.value = dict(paused=False, revision=10, startAuthorized=True,
                          startExpiresAt=datetime.fromtimestamp(time.time()+300, timezone.utc).isoformat())
        self.client = Mock()
        self.client.read.side_effect = lambda: dict(self.value)
        self.units = {name: {'active': 'inactive', 'enabled': 'disabled' if name.endswith('.timer') else 'static'}
                      for name in (*control.SERVICES, *control.TIMERS)}
        self.unit_patch = patch.object(control, 'unit_state', side_effect=lambda name: dict(self.units[name]))
        self.unit_patch.start()
        def command(args, **kwargs):
            if args[2:4] == ['start', '--no-block']:
                self.units['mls-grid-sync.service']['active'] = 'active'
            if args[2:4] == ['enable', '--now']:
                self.units[args[-1]] = {'active': 'active', 'enabled': 'enabled'}
            if args[2:4] == ['disable', '--now']:
                self.units[args[-1]] = {'active': 'inactive', 'enabled': 'disabled'}
            if args[2] == 'stop': self.units[args[-1]]['active'] = 'inactive'
            return Mock(returncode=0)
        self.run_patch = patch.object(control.subprocess, 'run', side_effect=command)
        self.run = self.run_patch.start()
        control.hold('incident')

    def tearDown(self):
        self.run_patch.stop(); self.unit_patch.stop(); self.patch.stop(); self.tmp.cleanup()

    def started_calls(self):
        return [c for c in self.run.call_args_list if c.args[0][2:4] == ['start', '--no-block']]

    def finish(self, state='complete'):
        attempt = control.read_attempt(); attempt['beganAt'] -= 10; control.save_attempt(attempt)
        at = datetime.now(timezone.utc).isoformat()
        (self.state/'latest-run.json').write_text(json.dumps({'state': state, 'startedAt': at, 'finishedAt': at}))
        self.units['mls-grid-sync.service']['active'] = 'inactive'

    def test_inactive_unloaded_service_does_not_require_reset_failed(self):
        run = self.run.side_effect
        def command(args, **kwargs):
            if args[2] == 'reset-failed':
                raise subprocess.CalledProcessError(1, args, stderr='Unit not loaded')
            return run(args, **kwargs)
        self.run.side_effect = command
        control.tick(self.client)
        self.assertEqual(len(self.started_calls()), 1)
        self.assertFalse((self.state/'API-PAUSED.json').exists())

    def test_failed_service_is_reset_before_start(self):
        self.units['mls-grid-sync.service']['active'] = 'failed'
        control.tick(self.client)
        commands = [c.args[0][2] for c in self.run.call_args_list]
        self.assertLess(commands.index('reset-failed'), commands.index('start'))
        self.assertEqual(len(self.started_calls()), 1)

    def test_first_sync_precedes_schedules_and_start_is_not_replayed(self):
        control.tick(self.client)
        self.assertFalse((self.state/'API-PAUSED.json').exists())
        self.assertTrue((self.state/'API-PAUSED.before-start-10.json').exists())
        self.assertEqual(len(self.started_calls()), 1)
        self.assertTrue(all(self.units[n]['enabled'] == 'disabled' for n in control.TIMERS))
        self.assertEqual(self.client.acknowledge.call_args.args[0]['phase'], 'starting')
        self.finish(); control.tick(self.client)
        self.assertEqual(self.client.acknowledge.call_args.args[0]['phase'], 'running')
        self.assertTrue(all(self.units[n]['enabled'] == 'enabled' for n in control.START_TIMERS))
        self.assertEqual(self.units['listings-video.timer']['enabled'], 'disabled')
        self.assertEqual(self.units['listings-drain.timer']['enabled'], 'disabled')
        control.tick(self.client)
        self.assertEqual(len(self.started_calls()), 1)

    def test_failed_or_partial_first_sync_locks_without_retry(self):
        control.tick(self.client); self.finish('partial'); control.tick(self.client)
        self.assertTrue((self.state/'API-PAUSED.json').exists())
        control.tick(self.client)
        self.assertEqual(len(self.started_calls()), 1)
        self.assertEqual(self.client.acknowledge.call_args.args[0]['phase'], 'stopped')

    def test_new_local_hold_is_not_cleared_by_old_start(self):
        control.tick(self.client)
        control.hold('provider still suspended')
        control.tick(self.client)
        self.assertTrue((self.state/'API-PAUSED.json').exists())
        self.assertEqual(len(self.started_calls()), 1)

    def test_expired_start_never_clears_hold_or_runs_worker(self):
        self.value['startExpiresAt'] = '2000-01-01T00:00:00Z'
        control.tick(self.client)
        self.assertTrue((self.state/'API-PAUSED.json').exists())
        self.assertEqual(self.started_calls(), [])

    def test_stop_wins_before_start(self):
        self.client.read.side_effect = [self.value, dict(paused=True, revision=11)]
        control.tick(self.client)
        self.assertTrue((self.state/'API-PAUSED.json').exists())
        self.assertEqual(self.started_calls(), [])

    def test_old_success_receipt_cannot_enable_schedules(self):
        control.tick(self.client); self.finish()
        (self.state/'latest-run.json').write_text(json.dumps({'state': 'complete', 'startedAt': '2000-01-01T00:00:00Z', 'finishedAt': '2000-01-01T00:00:00Z'}))
        control.tick(self.client)
        self.assertTrue((self.state/'API-PAUSED.json').exists())
        self.assertTrue(all(self.units[n]['enabled'] == 'disabled' for n in control.TIMERS))

    def test_stop_wins_before_schedules_are_enabled(self):
        control.tick(self.client); self.finish()
        self.client.read.side_effect = [self.value, dict(paused=True, revision=11)]
        control.tick(self.client)
        self.assertTrue((self.state/'API-PAUSED.json').exists())
        self.assertTrue(all(self.units[n]['enabled'] == 'disabled' for n in control.TIMERS))


if __name__ == '__main__': unittest.main()
