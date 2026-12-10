"""Fresh, public-display listing fields from the existing Heartland subscription.

Never persists private remarks, showing instructions, owner records, or tokens.
Missing public-display permission, photos, attribution, or dates excludes a row.
"""
import json
import os
import re
from datetime import date, datetime, timedelta, timezone
from urllib.parse import urlparse

import sys
from pathlib import Path
sys.path.insert(0, str(Path.home() / "mls-grid"))
from control import guarded_get
from dotenv import dotenv_values
from housing_runtime import BASE, save

def config():
    # Load only these two settings; never copy unrelated production secrets.
    from io import StringIO
    path = '/home/jelly/.config/tolley-security/production.env'
    with open(path) as f:
        selected = '\n'.join(line for line in f if line.startswith(('MLS_GRID_TOKEN=', 'MLS_GRID_ENDPOINT=')))
    existing = dotenv_values(stream=StringIO(selected))
    token = os.environ.get('MLS_GRID_TOKEN') or existing.get('MLS_GRID_TOKEN')
    endpoint = os.environ.get('MLS_GRID_ENDPOINT') or existing.get('MLS_GRID_ENDPOINT') or 'https://api.mlsgrid.com/v2'
    if not token or urlparse(endpoint).hostname != 'api.mlsgrid.com':
        raise RuntimeError('Existing MLS Grid connection unavailable')
    return endpoint.rstrip('/'), {'Authorization': 'Bearer ' + token, 'User-Agent': 'YourKCHomes/1.0'}

def normalize(s):
    return re.sub(r'[^a-z0-9]', '', (s or '').lower())

def public_listing(p, today):
    if p.get('MlgCanView') is not True or p.get('InternetEntireListingDisplayYN') is not True or p.get('InternetAddressDisplayYN') is not True:
        return None
    if p.get('StandardStatus') != 'Active' or p.get('PropertyType') != 'Residential':
        return None
    stamp = p.get('OnMarketDate') or p.get('ListingContractDate')
    try:
        if not 0 <= (today - date.fromisoformat(stamp[:10])).days <= 7: return None
    except (ValueError, TypeError):
        return None
    photos = [m['MediaURL'] for m in sorted(p.get('Media', []), key=lambda m: m.get('Order') or 0)
              if isinstance(m.get('MediaURL'), str) and m['MediaURL'].startswith('https://')
              and str(m.get('MediaType', '')).lower() in ('image', 'photo', 'jpeg', 'jpg')][:6]
    address = ' '.join(str(p[k]) for k in ('StreetNumber', 'StreetDirPrefix', 'StreetName', 'StreetSuffix', 'StreetDirSuffix', 'UnitNumber') if p.get(k))
    if not photos or not address or not p.get('ListOfficeName') or not p.get('ListPrice') or not p.get('ListingId'):
        return None
    baths = p.get('BathroomsTotalInteger')
    if baths is None and p.get('BathroomsFull') is not None:
        baths = p['BathroomsFull'] + .5 * (p.get('BathroomsHalf') or 0)
    sqft = p.get('LivingArea') or p.get('LivingAreaTotal') or p.get('AboveGradeFinishedArea')
    return {'address': f"{address}, {p.get('City','')}, {p.get('StateOrProvince','')} {p.get('PostalCode','')}",
            'city': p.get('City'), 'state': p.get('StateOrProvince'), 'price': f"${p['ListPrice']:,.0f}",
            'beds': str(p.get('BedroomsTotal') or ''), 'baths': str(baths if baths is not None else ''),
            'sqft': f'{sqft:,.0f}' if sqft else '', 'photos': photos,
            'mls': p['ListingId'], 'list_office': p['ListOfficeName'], 'on_market_date': stamp[:10],
            'observed_at': datetime.now(timezone.utc).isoformat(), 'source': 'Heartland MLS via MLS Grid',
            'mls_verified': True, 'mls_status': 'Active', 'url': ''}

def snapshot(today, force=False):
    cache = BASE / 'out' / str(today) / 'mlsgrid-public-listings.json'
    if cache.exists() and not force:
        data = json.loads(cache.read_text())
        if (datetime.now(timezone.utc)-datetime.fromisoformat(data['observedAt'])).total_seconds() < 7200:
            return data
    base, headers = config()
    since = (today - timedelta(days=8)).isoformat() + 'T00:00:00Z'
    params = {'$filter': f"OriginatingSystemName eq 'hmls' and StandardStatus eq 'Active' and PropertyType eq 'Residential' and MlgCanView eq true and ModificationTimestamp gt {since}", '$expand': 'Media', '$top': '1000'}
    url, rows, pages = base + '/Property', [], 0
    while url and pages < 5:
        if urlparse(url).hostname != 'api.mlsgrid.com': raise RuntimeError('Unexpected MLS pagination host')
        r = guarded_get(url, params=params, headers=headers, timeout=60)
        if not r.ok: raise RuntimeError(f'MLS Grid HTTP {r.status_code}')
        data = r.json()
        for p in data.get('value', []):
            parsed = public_listing(p, today)
            if parsed: rows.append(parsed)
        pages += 1
        url, params = data.get('@odata.nextLink'), None
    if url: raise RuntimeError('MLS collection exceeded bounded page limit; refusing incomplete coverage')
    data = {'observedAt': datetime.now(timezone.utc).isoformat(), 'rows': rows, 'pages': pages}
    save(cache, data); cache.chmod(0o600)
    return data

def collect(cities, today):
    data = snapshot(today)
    merged = BASE / 'out' / str(today) / 'listings.json'
    old = json.loads(merged.read_text()) if merged.exists() else []
    slugs = {c['slug'] for c in cities}
    old = [r for r in old if r.get('city_slug') not in slugs]
    for city in cities:
        # Config labels sometimes omit the state; Redfin URL supplies canonical
        # city/state names without being fetched.
        state, name = city['redfin_url'].rstrip('/').split('/')[-2:]
        rows = [dict(r, city_slug=city['slug'], area=city['label']) for r in data['rows']
                if normalize(r['city']) == normalize(name) and r['state'] == state]
        rows.sort(key=lambda r: (r['on_market_date'], r['mls']), reverse=True)
        rows = rows[:6]
        save(BASE / 'out' / str(today) / city['slug'] / 'listings.json', rows)
        old.extend(rows)
        print(json.dumps({'city': city['slug'], 'freshPublicListings': len(rows), 'source': 'MLS Grid'}), flush=True)
    save(merged, old)

def revalidate(rows):
    base, headers = config()
    for old in rows:
        ident = old['mls'].replace("'", "''")
        r = guarded_get(base + '/Property', params={'$filter': f"OriginatingSystemName eq 'hmls' and ListingId eq '{ident}'", '$expand': 'Media'}, headers=headers, timeout=30)
        if not r.ok: raise RuntimeError(f'Listing publication check HTTP {r.status_code}')
        current = [public_listing(p, date.today()) for p in r.json().get('value', [])]
        current = [p for p in current if p]
        if len(current) != 1 or any(current[0][k] != old[k] for k in ('address', 'price', 'beds', 'baths', 'sqft', 'list_office')):
            raise RuntimeError('Listing status, display permission, or facts changed; rebuild before publication')
