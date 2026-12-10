"""Durable admin stop for all managed MLS Grid callers. Never unlocks anything."""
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
        if value['paused']:
            hold('Admin emergency stop', value['revision'])
            raise RuntimeError('MLS Grid is locked by the admin emergency stop')
    except Exception:
        hold('Admin control unavailable or paused; requests blocked')
        raise RuntimeError('MLS Grid authorization unavailable or paused; request blocked') from None
    finally:
        if client:
            client.close()


def guarded_get(url, **kwargs):
    """Gate the older housing caller too, without exposing its token to the control."""
    before_request()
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


def tick(client):
    try:
        value = client.read()
    except Exception:
        hold('Website control unavailable; fail-closed stop')
        stop_jobs()
        raise RuntimeError('MLS control unreachable; local stop applied') from None
    if value['paused']:
        hold('Admin emergency stop', value['revision'])
    local_paused = (STATE / 'API-PAUSED.json').exists()
    units = stop_jobs() if local_paused else {name: unit_state(name) for name in (*SERVICES, *TIMERS)}
    client.acknowledge({'revision': value['revision'], 'localPaused': local_paused, 'units': units})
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
