#!/usr/bin/env python3
"""Reconcile captured public county rows into a private indexed parcel database.
All raw rows survive, including vacant/unaddressed parcels. Existing KCMO IDs are
preserved; ambiguous source rows never become additional homes. No debt inference.
"""
import collections,hashlib,json,os,re,sqlite3,sys
from datetime import datetime,timezone
from pathlib import Path
from shapely.geometry import Polygon,MultiPolygon,Point
from shapely.prepared import prep

COUNTIES={'20091','20103','20107','20121','20209','29013','29025','29037','29047','29049','29095','29107','29165','29177'}
def clean(v):return ' '.join(str(v or '').split())
def key(county,parcel):
 p=re.sub(r'[^A-Z0-9]','',clean(parcel).upper())
 # KCMO appends a constant 01 suffix to the official 14-character Clay APN.
 if county=='29047' and len(p)==16 and p.endswith('01'):p=p[:14]
 if county=='20103' and len(p)==18 and p.startswith('052'):p=p[3:]
 return p

def point(geom):
 rings=geom.get('rings',[])
 if not rings:return None
 polys=[Polygon(r) for r in rings if len(r)>=4]
 polys=[p if p.is_valid else p.buffer(0) for p in polys]
 if not polys:return None
 return max(polys,key=lambda p:p.area).representative_point()

def source_rows(root):
 for p in sorted(root.glob('page-*.json')):
  yield from json.loads(p.read_text())['features']

def is_address(v):
 return bool(v and len(v)<=300 and not re.match(r'^0+\b',v) and not any(x in v.upper() for x in ['NO ADDRESS','NOT ASSIGNED','UNKNOWN ADDRESS']))

def main(root,baseline):
 os.umask(0o077);root=Path(root);dbfile=root/'metro.sqlite3'
 if dbfile.exists():raise ValueError('Output exists; retain it and use a new output directory for rebuilds')
 db=sqlite3.connect(dbfile);db.execute('PRAGMA journal_mode=WAL');db.executescript('''
 CREATE TABLE raw_record(source TEXT, row_id TEXT, county TEXT, parcel_key TEXT, attributes TEXT, PRIMARY KEY(source,row_id));
 CREATE INDEX raw_parcel ON raw_record(county,parcel_key);
 CREATE TABLE parcel(county TEXT,parcel_key TEXT,property_parcel TEXT,address TEXT,lat REAL,lng REAL,units INTEGER,residential INTEGER,asof TEXT,source TEXT,owner TEXT,existing INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(county,parcel_key));
 CREATE TABLE ownership(county TEXT,parcel_key TEXT,source TEXT,asof TEXT,owner TEXT,PRIMARY KEY(county,parcel_key));
 CREATE TABLE quarantine(source TEXT,row_id TEXT,reason TEXT);
 CREATE TABLE receipt(source TEXT PRIMARY KEY,receipt TEXT);
 ''')
 with Path(baseline).open() as baseline_file:
  for line in baseline_file:
   o=json.loads(line)
   if o['payload']['kind']!='inventory':continue
   p=o['payload'];k=key(o['county'],o['parcel'])
   db.execute('INSERT OR IGNORE INTO parcel VALUES(?,?,?,?,?,?,?,?,?,?,?,1)',(o['county'],k,o['parcel'],p['address'],p['lat'],p['lng'],p['units'],p['residential'],o['recordedAt'],'kcmo-live-parcels',None))
 db.commit()
 bounds=[]
 for f in json.loads((root/'marc-counties.json').read_text())['features']:
  c=f['attributes']['FIPS']
  # County outlines have exterior rings plus holes; representative points only.
  geom=MultiPolygon([Polygon(r) for r in f['geometry']['rings'] if len(r)>=4])
  if not geom.is_valid:geom=geom.buffer(0)
  bounds.append((c,prep(geom)))
 names=['marc-regional-parcels','clay-parcels','jackson-assessor-stable','leavenworth-parcels']
 for name in names:
  directory=root/name;receipt=json.loads((directory/'receipt.json').read_text())
  if not receipt['reconciled']:raise ValueError('Unreconciled source')
  db.execute('INSERT INTO receipt VALUES(?,?)',(name,json.dumps(receipt)))
  count=0
  for f in source_rows(directory):
   a=f['attributes'];loc=point(f.get('geometry',{}));lat=loc.y if loc else None;lng=loc.x if loc else None
   units=residential=None;owner=None;asof=receipt['observedAt']
   if name=='marc-regional-parcels':
    rowid=str(a['OBJECTID']);cs=[c for c,g in bounds if loc and g.covers(loc)];county=cs[0] if len(cs)==1 else None
    parcel=a.get('ParcelID');address=clean(a.get('SitusAddress'));label=clean(a.get('EX_LandUse'))
    if label in ['SF','TH']:units=1;residential=True
    elif label=='MF':residential=True
    elif label in ['VAC','VAC/AG','RET','PUB','AG','IND','OFF','CA','PKG','OS','UTIL','EDU','HOTEL','HOS']:residential=False
    if a.get('DataDate'):asof=datetime.fromtimestamp(a['DataDate']/1000,timezone.utc).isoformat(timespec='milliseconds').replace('+00:00','Z')
   elif name=='clay-parcels':
    county='29047';rowid=str(a['objectid']);parcel=a.get('parcel_id')
    address=clean(' '.join(clean(a.get(x)) for x in ['situs_num','situs_street_prefx','situs_st_name','situs_street_sufix']))
    owner=clean(' '.join(clean(a.get(x)) for x in ['current_owner','co_owner']))
   elif name=='jackson-assessor-stable':
    county='29095';rowid=str(a['property_id']);parcel=a.get('parcel_number');address=clean(a.get('situs_address'));owner=clean(a.get('owner_info'))
    label=clean(a.get('landuse_cd_descr'));units={'SF RESIDENCE':1,'SF TOWNHOUSE':1,'SF CONDO':1,'DUPLEX':2,'TRIPLEX':3,'FOURPLEX':4}.get(label)
    residential=True if units else False if label.startswith('VACANT') or label.startswith('UNIMP.') else None
   else:
    county='20103';rowid=str(a['OBJECTID']);parcel=a.get('PID');address=clean(a.get('SiteAddr')).split(',')[0].strip()
   k=key(county,parcel) if county else ''
   db.execute('INSERT INTO raw_record VALUES(?,?,?,?,?)',(name,rowid,county,k,json.dumps(a)))
   reason=None
   if county not in COUNTIES or not k:reason='missing or ambiguous county/parcel'
   elif not is_address(address):reason='missing or unassigned address; retained as parcel only'
   elif name=='marc-regional-parcels' and a.get('NotDuplicate')==0:reason='source flags duplicate parcel shape'
   elif name=='leavenworth-parcels' and a.get('Secured') not in [None,'','N','No','NO',0,'0',False,'False','false']:reason='source secured flag; no current publication'
   if reason:
    if reason=='source secured flag; no current publication':db.execute('DELETE FROM parcel WHERE county=? AND parcel_key=? AND existing=0',(county,k))
    db.execute('INSERT INTO quarantine VALUES(?,?,?)',(name,rowid,reason));continue
   if owner:db.execute('INSERT OR REPLACE INTO ownership VALUES(?,?,?,?,?)',(county,k,name,receipt['observedAt'],owner))
   existing=db.execute('SELECT * FROM parcel WHERE county=? AND parcel_key=?',(county,k)).fetchone()
   if existing:
    if existing[-1]:continue # Preserve the original Bob/KCMO observations and rights.
    if name=='jackson-assessor-stable':
     db.execute('UPDATE parcel SET address=?,units=?,residential=?,asof=?,source=?,owner=? WHERE county=? AND parcel_key=?',(address,units,residential,asof,name,owner,county,k))
    elif name=='clay-parcels':db.execute('UPDATE parcel SET owner=? WHERE county=? AND parcel_key=?',(owner,county,k))
    elif name==existing[9]:
     if address!=existing[3]:db.execute('INSERT INTO quarantine VALUES(?,?,?)',(name,rowid,'same parcel has multiple addresses; one parcel retained, units unknown'));db.execute('UPDATE parcel SET units=NULL WHERE county=? AND parcel_key=?',(county,k))
   else:
    db.execute('INSERT INTO parcel VALUES(?,?,?,?,?,?,?,?,?,?,?,0)',(county,k,k,address,lat,lng,units,residential,asof,name,owner))
   count+=1
   if count%20000==0:db.commit();print(json.dumps({'normalizedSource':name,'processed':count}),flush=True)
  db.commit();print(json.dumps({'finishedSource':name,'sourceCount':receipt['sourceCount']}),flush=True)
 # Only ownership evidenced directly in county snapshots; nothing from mortgage-company fields.
 out=root/'canonical.jsonl';counts=collections.Counter();observations=0
 with out.open('w') as stream:
  for c,k,p,address,lat,lng,units,residential,asof,source,owner,existing in db.execute('SELECT * FROM parcel ORDER BY county,parcel_key'):
   if existing:continue
   r=json.loads(db.execute('SELECT receipt FROM receipt WHERE source=?',(source,)).fetchone()[0])
   common=dict(county=c,parcel=p,effectiveAt=asof,recordedAt=asof,sourceUrl=r['source'],match='exact_parcel',deleted=False)
   payload=dict(kind='inventory',address=address,units=units,residential=None if residential is None else bool(residential),newConstruction=None,lat=lat,lng=lng,aliases=[],buildingCount=None)
   stream.write(json.dumps(dict(common,recordId='inventory:'+c+':'+p,payload=payload))+'\n');counts[c]+=1;observations+=1
   # Ownership remains its own dated county snapshot, never a deed/purchase event.
  for c,p,owner,source,asof in db.execute('SELECT o.county,p.property_parcel,o.owner,o.source,o.asof FROM ownership o JOIN parcel p ON p.county=o.county AND p.parcel_key=o.parcel_key WHERE p.existing=0'):
   r=json.loads(db.execute('SELECT receipt FROM receipt WHERE source=?',(source,)).fetchone()[0])
   owner_type='llc' if re.search(r'\bL\.?L\.?C\.?\b',owner,re.I) else 'trust' if re.search(r'\b(trust|trustee|trustees)\b',owner,re.I) else 'unknown'
   common=dict(county=c,parcel=p,effectiveAt=asof,recordedAt=asof,sourceUrl=r['source'],match='exact_parcel',deleted=False)
   payload=dict(kind='ownership',owner=owner[:300],ownerType=owner_type,transferType='snapshot',price=None,purchasedOn=None,rentalVerified=None)
   stream.write(json.dumps(dict(common,recordId='owner:'+c+':'+p,payload=payload))+'\n');observations+=1
 report={'uniqueAddressableParcels':db.execute('SELECT count(*) FROM parcel').fetchone()[0],'newParcels':sum(counts.values()),'newByCounty':dict(counts),'rawRows':db.execute('SELECT count(*) FROM raw_record').fetchone()[0],'quarantine':db.execute('SELECT reason,count(*) FROM quarantine GROUP BY reason').fetchall(),'observations':observations,'canonicalSha256':hashlib.sha256(out.read_bytes()).hexdigest(),'completeMetroInventory':False}
 (root/'normalization-receipt.json').write_text(json.dumps(report,indent=2));db.execute('PRAGMA wal_checkpoint(TRUNCATE)');db.close();print(json.dumps(report),flush=True)
if __name__=='__main__':main(*sys.argv[1:])
