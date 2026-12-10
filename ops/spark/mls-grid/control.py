"""Durable stop and one-shot, explicitly authorized recovery of the controlled feed."""
import json
import os
import subprocess
import time
from datetime import datetime, timezone
from pathlib import Path

import requests
from dotenv import dotenv_values

STATE = Path.home() / 'mls-grid/state'
CONTROL_URL = 'https://www.tolley.io/api/svc/mls-grid-control'
SERVICES = ('mls-grid-sync.service', 'investor-research.service', 'listings-video.service', 'listings-drain.service')
TIMERS = tuple(name.replace('.service', '.timer') for name in SERVICES)
START_TIMERS = ('mls-grid-sync.timer', 'investor-research.timer')


def hold(reason, revision=None):
    STATE.mkdir(mode=0o700, parents=True, exist_ok=True)
    target = STATE / 'API-PAUSED.json'
    if target.exists():
        try:
            previous = json.loads(target.read_text())
            if revision is None or previous.get('revision') == revision:
                return
        except (ValueError, OSError):
            pass
    value = {'at': datetime.now(timezone.utc).isoformat(), 'reason': reason, 'revision': revision}
    # Unique temporary file: request guard and watchdog may trip concurrently.
    temporary = STATE / ('api-pause-' + str(os.getpid()) + '.tmp')
    temporary.write_text(json.dumps(value) + '\n')
    temporary.chmod(0o600)
    temporary.replace(target)


class Client:
    def __init__(self):
        cfg = dotenv_values(Path.home() / '.config/tolley-mls/control.env')
        token = cfg.get('MLS_CONTROL_TOKEN')
        if not token:
            raise RuntimeError('MLS admin control is not configured')
        self.session = requests.Session()
        self.session.trust_env = False
        self.session.headers.update({'Authorization': 'Bearer ' + token})

    def read(self):
        response = self.session.get(CONTROL_URL, timeout=(3, 5), allow_redirects=False)
        try:
            response.raise_for_status()
            value = response.json()
            if (type(value.get('paused')) is not bool or type(value.get('revision')) is not int
                    or value['revision'] < 1):
                raise ValueError('Invalid control response')
            return value
        finally:
            response.close()

    def acknowledge(self, value):
        response = self.session.post(CONTROL_URL, json=value, timeout=(3, 5), allow_redirects=False)
        try:
            response.raise_for_status()
        finally:
            response.close()

    def close(self):
        self.session.close()


def before_request():
    """No successful current authorization means no MLS request. No cached allow."""
    if (STATE / 'API-PAUSED.json').exists():
        raise RuntimeError('MLS Grid is locked by the local emergency stop')
    client = None
    try:
        client = Client()
        value = client.read()
        if value['paused'] or value.get('startAuthorized') is not True:
            hold('Admin emergency stop', value['revision'])
            raise RuntimeError('MLS Grid is locked by the admin emergency stop')
        return value
    except Exception:
        hold('Admin control unavailable or paused; requests blocked')
        raise RuntimeError('MLS Grid authorization unavailable or paused; request blocked') from None
    finally:
        if client:
            client.close()


def guarded_get(url, **kwargs):
    """Gate the older housing caller too, without exposing its token to the control."""
    value = before_request()
    if value.get('legacyEnabled') is not True:
        raise RuntimeError('Legacy MLS listing requests remain disabled; use the controlled replica')
    kwargs['allow_redirects'] = False
    return requests.get(url, **kwargs)


def unit_state(unit):
    result = subprocess.run(['systemctl', '--user', 'show', unit, '-p', 'ActiveState', '-p', 'UnitFileState', '-p', 'LoadState'],
                            capture_output=True, text=True, timeout=5)
    values = dict(line.split('=', 1) for line in result.stdout.splitlines() if '=' in line)
    if values.get('LoadState') == 'not-found':
        return {'active': 'inactive', 'enabled': 'not-found'}
    active = values.get('ActiveState', 'unknown')
    return {'active': active if active in ['inactive', 'failed', 'active', 'activating', 'deactivating'] else 'unknown',
            'enabled': values.get('UnitFileState', 'unknown')}


def stop_jobs():
    # Write the hold before issuing systemd commands. An unsuccessful stop is never
    # reported as confirmed; the next heartbeat retries and reports measured state.
    hold('MLS Grid emergency stop')
    for timer in TIMERS:
        state = unit_state(timer)
        if state['active'] != 'inactive' or state['enabled'] not in ['disabled', 'masked', 'not-found']:
            subprocess.run(['systemctl', '--user', 'disable', '--now', timer], capture_output=True, timeout=10)
    for service in SERVICES:
        if unit_state(service)['active'] not in ['inactive', 'failed']:
            subprocess.run(['systemctl', '--user', 'stop', service], capture_output=True, timeout=10)
    return {name: unit_state(name) for name in (*SERVICES, *TIMERS)}


def epoch(value):
    return datetime.fromisoformat(value.replace('Z', '+00:00')).timestamp()


def read_attempt():
    path = STATE / 'start-attempt.json'
    return json.loads(path.read_text()) if path.exists() else {}


def save_attempt(value):
    target = STATE / 'start-attempt.json'
    temporary = STATE / 'start-attempt.tmp'
    temporary.write_text(json.dumps(value) + '\n')
    temporary.chmod(0o600)
    temporary.replace(target)


def verify_start(client, value):
    current = client.read()
    if current['paused'] or current['revision'] != value['revision'] or current.get('startAuthorized') is not True:
        raise RuntimeError('Start was superseded or revoked')


def begin_start(client, value):
    if value.get('startAuthorized') is not True or epoch(value.get('startExpiresAt', '')) <= time.time():
        raise RuntimeError('Fresh admin start authorization required')
    verify_start(client, value)
    # Consume before changing the hold. A crash cannot silently replay this start.
    attempt = {'revision': value['revision'], 'phase': 'starting', 'beganAt': time.time()}
    save_attempt(attempt)
    hold_path = STATE / 'API-PAUSED.json'
    if hold_path.exists():
        hold_path.replace(STATE / ('API-PAUSED.before-start-' + str(value['revision']) + '.json'))
    verify_start(client, value)
    # Inactive oneshot units may be unloaded by systemd; reset-failed then fails
    # even though start can load them normally. Only reset an actual failure.
    if unit_state('mls-grid-sync.service')['active'] == 'failed':
        subprocess.run(['systemctl', '--user', 'reset-failed', 'mls-grid-sync.service'], check=True, capture_output=True, timeout=10)
    subprocess.run(['systemctl', '--user', 'start', '--no-block', 'mls-grid-sync.service'], check=True, capture_output=True, timeout=10)
    return attempt


def advance_start(client, value, attempt):
    if time.time() - attempt['beganAt'] < 5:
        return attempt
    if time.time() - attempt['beganAt'] > 900:
        raise RuntimeError('First controlled sync did not finish in time')
    state = unit_state('mls-grid-sync.service')['active']
    if state in ['active', 'activating', 'deactivating']:
        return attempt
    if state != 'inactive':
        raise RuntimeError('First controlled sync failed')
    receipt = json.loads((STATE / 'latest-run.json').read_text())
    if (receipt.get('state') != 'complete' or epoch(receipt.get('startedAt', '')) < attempt['beganAt']
            or epoch(receipt.get('finishedAt', '')) < attempt['beganAt']):
        raise RuntimeError('A successful fresh MLS sync is required before restoring schedules')
    verify_start(client, value)
    for timer in START_TIMERS:
        subprocess.run(['systemctl', '--user', 'enable', '--now', timer], check=True, capture_output=True, timeout=10)
    attempt = {**attempt, 'phase': 'running'}
    save_attempt(attempt)
    return attempt


def tick(client):
    try:
        value = client.read()
    except Exception:
        hold('Website control unavailable; fail-closed stop')
        stop_jobs()
        raise RuntimeError('MLS control unreachable; local stop applied') from None
    if value['paused']:
        hold('Admin emergency stop', value['revision'])
    else:
        try:
            attempt = read_attempt()
            if value.get('startAuthorized') is not True:
                raise RuntimeError('Admin start authorization missing')
            if attempt.get('revision') != value['revision']:
                attempt = begin_start(client, value)
            if not (STATE / 'API-PAUSED.json').exists():
                if attempt.get('phase') == 'starting':
                    attempt = advance_start(client, value, attempt)
                elif attempt.get('phase') == 'running':
                    if (unit_state('mls-grid-sync.service')['active'] == 'failed'
                            or any(unit_state(name) != {'active': 'active', 'enabled': 'enabled'} for name in START_TIMERS)):
                        raise RuntimeError('Controlled sync or schedules stopped unexpectedly')
                else:
                    raise RuntimeError('Unknown start attempt state')
        except Exception as error:
            print(json.dumps({'state': 'start_failed', 'revision': value['revision'], 'error': type(error).__name__}), flush=True)
            hold('Controlled start failed or authorization unavailable; access locked', value['revision'])
    local_paused = (STATE / 'API-PAUSED.json').exists()
    units = stop_jobs() if local_paused else {name: unit_state(name) for name in (*SERVICES, *TIMERS)}
    phase = 'stopped' if local_paused else read_attempt().get('phase', 'starting')
    client.acknowledge({'revision': value['revision'], 'localPaused': local_paused, 'units': units, 'protocol': 2, 'phase': phase})
    return {'paused': local_paused, 'revision': value['revision']}


def main():
    os.umask(0o077)
    while True:
        client = None
        try:
            client = Client()
            tick(client)
        except Exception as error:
            hold('MLS control watchdog error; fail-closed stop')
            try:
                stop_jobs()
            except Exception:
                pass
            print(json.dumps({'state': 'held', 'error': type(error).__name__}), flush=True)
        finally:
            if client:
                client.close()
        time.sleep(5)


if __name__ == '__main__':
    main()
