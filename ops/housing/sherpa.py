#!/usr/bin/env python3
"""Shared, bounded Skip Sherpa client. Credentials and contact evidence stay private."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import sqlite3
import sys
import time
from datetime import datetime, timezone

import requests
from jsonschema import Draft202012Validator

BASE = Path(__file__).resolve().parent
CONFIG = Path.home() / '.config/skip-sherpa'
STATE = Path.home() / '.local/share/skip-sherpa'
ENDPOINTS = {
    'property': ('properties', 'property_lookups', 'property_results', 'PropertyLookup'),
    'details': ('property_details', 'property_details_lookups', 'property_details_results', 'PropertyDetailsLookup'),
    'apn': ('apn_properties', 'apn_property_lookups', 'apn_property_results', 'APNPropertyLookup'),
    'person': ('person', 'person_lookups', 'person_results', 'PersonLookup'),
    'phone': ('reverse_phone', 'reverse_phone_lookups', 'reverse_phone_results', 'ReversePhoneLookup'),
    'business': ('business', 'business_lookups', 'business_results', 'BusinessSearchLookup'),
    'dnc': ('dnc/status', 'numbers', None, None),
}

class SherpaError(Exception):
    pass

def pick(value, fields):
    return {k: value[k] for k in fields if k in value} if isinstance(value, dict) else {}

def address(value):
    out = pick(value, ['delivery_line1', 'delivery_line2', 'last_line', 'is_verified_deliverable'])
    if isinstance(value, dict) and isinstance(value.get('us_address'), dict):
        out['us_address'] = pick(value['us_address'], ['street', 'city', 'state', 'zipcode'])
    return out

def contact(value):
    if not isinstance(value, dict):
        return {}
    out = pick(value, ['name'])
    if isinstance(value.get('person_name'), dict):
        out['person_name'] = pick(value['person_name'], ['first_name', 'middle_name', 'last_name', 'suffix'])
    out['emails'] = [pick(e, ['email_address']) for e in value.get('emails', []) if isinstance(e, dict)]
    out['phone_numbers'] = []
    for p in value.get('phone_numbers', []):
        if not isinstance(p, dict):
            continue
        phone = pick(p, ['e164_format', 'local_format', 'type', 'last_seen'])
        statuses = [pick(s, ['is_dnc', 'is_registered', 'iso3166_geocode']) for s in p.get('dnc_statuses', [])]
        phone['dnc_statuses'] = statuses
        phone['dnc'] = 'listed' if any(s.get('is_dnc') is True or s.get('is_registered') is True for s in statuses) else (
            'not_listed' if statuses and all(s.get('is_dnc') is False and s.get('is_registered') is False for s in statuses) else 'unknown')
        out['phone_numbers'].append(phone)
    out['addresses'] = [address(a) for a in value.get('addresses', []) if isinstance(a, dict)]
    if isinstance(value.get('associated_persons'), list):
        out['associated_persons'] = [{'role': p.get('role'), 'person': contact(p.get('person'))}
                                     for p in value['associated_persons'] if isinstance(p, dict)]
    return out

def project(kind, raw):
    """Allowlist contact/property facts; never retain raw identity/background payloads."""
    if kind == 'dnc':
        # DNC shape is kept separate from paid person/property lookups.
        if not isinstance(raw, list):
            raise SherpaError('unexpected_dnc_response')
        return {'results': [{'number':r.get('number'), 'dnc_status':pick(r.get('dnc_status'),
                ['is_dnc','is_registered','iso3166_geocode'])} for r in raw if isinstance(r,dict)]}
    if not isinstance(raw, dict):
        raise SherpaError('unexpected_response')
    rows = raw.get(ENDPOINTS[kind][2])
    if not isinstance(rows, list) or len(rows) != 1:
        raise SherpaError('unexpected_response_envelope')
    results = []
    for r in rows:
        out = pick(r, ['status_code', 'expected_results', 'page', 'total_pages'])
        if isinstance(r.get('property'), dict):
            p = r['property']
            out['property'] = {'apn': p.get('apn'), 'address': address(p.get('address')),
                               'tax_mailing_address': address(p.get('tax_mailing_address')), 'owners': []}
            for owner in p.get('owners', []):
                out['property']['owners'].append({k: contact(owner[k]) for k in ('person', 'business') if isinstance(owner.get(k), dict)})
        if isinstance(r.get('persons'), list):
            out['persons'] = [contact(p) for p in r['persons']]
        if isinstance(r.get('businesses'), list):
            out['businesses'] = [contact(b) for b in r['businesses']]
        if kind == 'details' and isinstance(r.get('properties'), list):
            out['properties'] = []
            for p in r['properties']:
                details = pick(p, ['full_address','bathrooms','bedrooms','estimated_equity','estimated_value',
                    'square_feet','lot_square_feet','year_built','ownership_type','property_class','property_type',
                    'county','hoa','garage','pool','within_flood_zone','on_market','owner_occupied'])
                details['owners'] = [pick(o,['first_name','last_name']) for o in p.get('owners',[])]
                details['tax_assessments'] = [pick(a,['year','assessed_value','improvement_value','tax_amount','tax_rate']) for a in p.get('tax_assessments',[])]
                details['transactions'] = [pick(t,['recording_date','sale_amount','loan1_term','document_type']) for t in p.get('transactions',[])]
                out['properties'].append(details)
        results.append(out)
    return {'results': results}

def normalize(kind, lookup):
    if kind not in ENDPOINTS or not isinstance(lookup, dict):
        raise SherpaError('unsupported_lookup')
    lookup = json.loads(json.dumps(lookup))
    if kind == 'dnc':
        if set(lookup) != {'numbers'} or not isinstance(lookup['numbers'], list) or not 1 <= len(lookup['numbers']) <= 10:
            raise SherpaError('provide_1_to_10_phone_numbers')
        lookup['numbers'] = [normalize_phone(p) for p in lookup['numbers']]
        return lookup
    spec = json.loads((BASE / 'openapi.json').read_text())
    schema = {'$ref': '#/components/schemas/' + ENDPOINTS[kind][3], 'components': spec['components']}
    if not Draft202012Validator(schema).is_valid(lookup):
        raise SherpaError('invalid_lookup_schema')
    # Narrower than the vendor: no age, background, debt, or broad name-only discovery.
    allowed = {
        'property': {'property_address_lookup'}, 'apn': {'apn_property_lookup'},
        'details': {'street','street2','city','state','zipcode','apn','fips','county'},
        'person': {'first_name', 'middle_name', 'last_name', 'email', 'phone_number', 'mailing_addresses'},
        'phone': {'phone_number'}, 'business': {'business_name', 'mailing_address'},
    }[kind]
    if set(lookup) - allowed:
        raise SherpaError('unsupported_lookup_fields')
    if kind in ('phone', 'person') and lookup.get('phone_number'):
        lookup['phone_number'] = normalize_phone(lookup['phone_number'])
    if kind == 'person':
        if not (lookup.get('phone_number') or lookup.get('email') or (lookup.get('last_name') and lookup.get('mailing_addresses'))):
            raise SherpaError('person_requires_phone_email_or_name_and_address')
        if lookup.get('email'):
            lookup['email'] = lookup['email'].strip().lower()
            if not re.fullmatch(r'[^\s@]+@[^\s@]+\.[^\s@]+', lookup['email']):
                raise SherpaError('invalid_email')
    addresses = ([{k:v for k,v in lookup.items() if k in {'street','street2','city','state','zipcode'}}] if kind == 'details' and not lookup.get('apn') else
                 [lookup['property_address_lookup']] if kind == 'property' else
                 lookup.get('mailing_addresses', []) if kind == 'person' else
                 [lookup['mailing_address']] if kind == 'business' and lookup.get('mailing_address') else [])
    for a in addresses:
        if set(a) - {'street', 'street2', 'city', 'state', 'zipcode'}:
            raise SherpaError('unsupported_address_fields')
        for k, v in list(a.items()):
            if isinstance(v, str):
                a[k] = ' '.join(v.split()).upper()
        if not a.get('street') or not (a.get('zipcode') or (a.get('city') and a.get('state'))):
            raise SherpaError('address_requires_street_and_city_state_or_zip')
    if kind == 'details' and not lookup.get('apn'):
        lookup.update(addresses[0])
    if kind == 'apn' or (kind == 'details' and lookup.get('apn')):
        a = lookup['apn_property_lookup'] if kind == 'apn' else lookup
        if not (a.get('fips') or (a.get('county') and a.get('state'))):
            raise SherpaError('apn_requires_county_state_or_fips')
    return lookup

def normalize_phone(value):
    n = re.sub(r'\D', '', str(value))
    if len(n) == 11 and n.startswith('1'):
        n = n[1:]
    if len(n) != 10 or n[0] not in '23456789' or n[3] not in '23456789':
        raise SherpaError('invalid_us_phone')
    return '+1' + n

class Client:
    def __init__(self, config=CONFIG, state=STATE, transport=None, clock=time.time):
        os.umask(0o077)
        self.config, self.state, self.clock = Path(config), Path(state), clock
        self.state.mkdir(parents=True, exist_ok=True, mode=0o700)
        self.state.chmod(0o700)
        self.db = sqlite3.connect(self.state / 'ledger.sqlite3', timeout=30, isolation_level=None)
        self.db.row_factory = sqlite3.Row
        self.db.execute('PRAGMA journal_mode=WAL')
        self.db.executescript('''CREATE TABLE IF NOT EXISTS lookups (
          id INTEGER PRIMARY KEY, fingerprint TEXT NOT NULL, kind TEXT NOT NULL,
          started REAL NOT NULL, mode TEXT NOT NULL, units INTEGER NOT NULL,
          status TEXT NOT NULL, result TEXT, expires REAL NOT NULL);
          CREATE INDEX IF NOT EXISTS lookup_fingerprint ON lookups(fingerprint, started DESC);''')
        self.db.execute('CREATE TABLE IF NOT EXISTS provider_budget (id INTEGER PRIMARY KEY CHECK(id=1), remaining INTEGER NOT NULL, observed REAL NOT NULL, reserved INTEGER NOT NULL)')
        self.transport = transport or self.send

    def policy(self):
        return json.loads((self.config / 'policy.json').read_text())

    def status(self):
        now = self.clock(); p = self.policy()
        since = now - 31 * 86400
        day = now - 86400
        total = self.db.execute('SELECT COALESCE(SUM(units),0) FROM lookups WHERE started > ?', (since,)).fetchone()[0]
        auto = self.db.execute("SELECT COALESCE(SUM(units),0) FROM lookups WHERE started > ? AND mode='automatic'", (since,)).fetchone()[0]
        daily = self.db.execute("SELECT COALESCE(SUM(units),0) FROM lookups WHERE started > ? AND mode='automatic'", (day,)).fetchone()[0]
        ext = max(0, int(p.get('external_hits', 0)))
        limit = min(200, int(p.get('total_limit', 200)))
        observation = self.db.execute('SELECT * FROM provider_budget WHERE id=1').fetchone()
        provider_left = None
        if observation:
            all_reserved = self.db.execute('SELECT COALESCE(SUM(units),0) FROM lookups').fetchone()[0]
            provider_left = max(0, observation['remaining'] - max(0, all_reserved-observation['reserved']))
        local_left = max(0,limit-total-ext)
        return {'provider_remaining_observed':observation['remaining'] if observation else None,
                'provider_observed_at':observation['observed'] if observation else None,
                'remaining_guarded_budget':min(local_left,provider_left) if provider_left is not None else local_left,
                'configured': (self.config / 'api-key').is_file(), 'window_days':31,
                'limit':limit, 'reserved_attempts':total, 'external_hits_reserved':ext,
                'remaining_local_budget':max(0, limit-total-ext), 'automatic_attempts':auto,
                'automatic_last_24h':daily, 'automatic_limit':min(150, int(p.get('automatic_limit',150))),
                'automatic_daily_limit':min(5,int(p.get('automatic_daily_limit',5))),
                'external_usage_confirmed':p.get('external_usage_confirmed',False),
                'note':'Local conservative request budget, not the vendor account balance. Errors/timeouts also reserve a hit.'}

    def observe_budget(self, value):
        # A higher header does not prove a billing reset. Raise only after account review.
        try:
            remaining = int(value)
        except (TypeError,ValueError):
            return
        if remaining < 0 or remaining > 200:
            return
        self.db.execute('BEGIN IMMEDIATE')
        try:
            reserved = self.db.execute('SELECT COALESCE(SUM(units),0) FROM lookups').fetchone()[0]
            old = self.db.execute('SELECT * FROM provider_budget WHERE id=1').fetchone()
            if old:
                remaining = min(remaining,max(0,old['remaining']-max(0,reserved-old['reserved'])))
            self.db.execute('INSERT INTO provider_budget VALUES(1,?,?,?) ON CONFLICT(id) DO UPDATE SET remaining=excluded.remaining,observed=excluded.observed,reserved=excluded.reserved', (remaining,self.clock(),reserved))
            self.db.execute('COMMIT')
        except Exception:
            self.db.execute('ROLLBACK')
            raise

    def send(self, kind, lookup):
        path, key, _, _ = ENDPOINTS[kind]
        body = lookup if kind == 'dnc' else {key: [lookup]}
        session = requests.Session()
        session.trust_env = False
        try:
            response = session.put('https://skipsherpa.com/api/' + path,
                headers={'API-Key':(self.config / 'api-key').read_text().strip(), 'Accept':'application/json'},
                json=body, timeout=(10,90), allow_redirects=False)
            self.observe_budget(response.headers.get('x-api-key-tries-left'))
            if response.status_code == 404 and kind != 'dnc':
                raw = response.json()
                rows = raw.get(ENDPOINTS[kind][2]) if isinstance(raw, dict) else None
                # Only the provider's explicit no-result envelope is a cached no-match.
                if isinstance(rows,list) and len(rows)==1 and rows[0].get('status_code')==404 and not any(rows[0].get(k) for k in ('persons','property','properties','businesses')):
                    return raw
            if not response.ok:
                raise SherpaError('provider_http_' + str(response.status_code))
            return response.json()
        except requests.RequestException:
            raise SherpaError('provider_network_error_no_automatic_retry') from None
        except ValueError:
            raise SherpaError('provider_invalid_json_no_automatic_retry') from None
        finally:
            session.close()

    def lookup(self, kind, data, reason, automatic=False):
        if not isinstance(reason,str) or len(reason.strip()) < 8:
            raise SherpaError('verification_reason_required')
        lookup = normalize(kind, data)
        fingerprint = hashlib.sha256(json.dumps([kind,lookup],sort_keys=True,separators=(',',':')).encode()).hexdigest()
        now = self.clock(); units = 0 if kind == 'dnc' else 1
        self.db.execute('BEGIN IMMEDIATE')
        try:
            old = self.db.execute('SELECT * FROM lookups WHERE fingerprint=? ORDER BY id DESC LIMIT 1', (fingerprint,)).fetchone()
            if old and old['expires'] > now:
                if old['status'] != 'complete':
                    raise SherpaError('previous_attempt_pending_or_failed_no_repeat')
                result = json.loads(old['result']); result['cached'] = True
                self.db.execute('COMMIT')
                return result
            s = self.status()
            if units and s['remaining_guarded_budget'] < units:
                raise SherpaError('monthly_budget_exhausted')
            if automatic and units and (s['automatic_attempts'] >= s['automatic_limit'] or s['automatic_last_24h'] >= s['automatic_daily_limit']):
                raise SherpaError('automatic_budget_exhausted')
            ident = self.db.execute('INSERT INTO lookups(fingerprint,kind,started,mode,units,status,expires) VALUES(?,?,?,?,?,?,?)',
                (fingerprint,kind,now,'automatic' if automatic else 'manual',units,'pending',now+31*86400)).lastrowid
            self.db.execute('COMMIT')
        except Exception:
            if self.db.in_transaction:
                self.db.execute('ROLLBACK')
            raise
        try:
            raw = self.transport(kind, lookup)
            result = {'provider':'Skip Sherpa', 'source':'https://skipsherpa.com/api/docs', 'kind':kind,
                      'checked_at':datetime.fromtimestamp(now,timezone.utc).isoformat(), 'cached':False,
                      'lookup_id':ident,'verification':'Third-party evidence; identity/ownership and contact permission require review.',
                      **project(kind,raw)}
            # No-match responses are cached as well; no second paid fallback is automatic.
            self.db.execute("UPDATE lookups SET status='complete',result=?,expires=? WHERE id=?",
                            (json.dumps(result),now+(86400 if kind=='dnc' else 30*86400),ident))
            return result
        except Exception as exc:
            self.db.execute("UPDATE lookups SET status='failed' WHERE id=?",(ident,))
            if isinstance(exc,SherpaError):
                raise
            raise SherpaError('lookup_failed_no_automatic_retry') from None

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('command', choices=['status', *ENDPOINTS])
    parser.add_argument('--input', default='-', help='JSON lookup file, or stdin')
    parser.add_argument('--reason', default='')
    parser.add_argument('--automatic', action='store_true')
    args=parser.parse_args()
    try:
        client=Client()
        if args.command=='status': result=client.status()
        else:
            data=json.load(sys.stdin) if args.input=='-' else json.loads(Path(args.input).read_text())
            result=client.lookup(args.command,data,args.reason,args.automatic)
        print(json.dumps(result))
    except (SherpaError, ValueError, OSError) as e:
        print(json.dumps({'error':str(e) if isinstance(e,SherpaError) else type(e).__name__}))
        return 1
    return 0

if __name__=='__main__':
    raise SystemExit(main())
