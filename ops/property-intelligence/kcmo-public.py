#!/usr/bin/env python3
"""Bounded, resumable KCMO open-data baseline. No MLS access. Originals retained.
Usage: kcmo-public.py OUTPUT_DIRECTORY
Capture time is the observation time of the live city service; not a deed date.
"""
import hashlib,json,os,sqlite3,sys,time
from datetime import datetime,timezone
from pathlib import Path
import requests
BASE='https://data.kcmo.org'
DATASET='6g4y-sh3m'
LIVE='https://mapd.kcmo.org/kcgis/rest/services/AGOL/MapServer/6'
COUNTIES={'JA':'29095','CL':'29047','PL':'29165','CA':'29037'}
UNITS={'1111':1,'1121':1,'1122':2,'1123':3,'1124':4}
def owner_type(name):
 import re
 if re.search(r'\bL\.?L\.?C\.?\b',name,re.I):return 'llc'
 if re.search(r'\b(trust|trustee|trustees)\b',name,re.I):return 'trust'
 return 'unknown'
def canonical(row,asof):
 apn=(row.get('apn') or '').strip();county=COUNTIES.get(apn[:2]);address=(row.get('address') or '').strip()
 if not county or not apn[2:] or not address:return []
 code=str(row.get('landusecode') or '');units=UNITS.get(code)
 residential=True if code in UNITS or code in ['1112','1125','1126'] else None if not code or code in ['0','9210','9250','9260','9270','9280'] else False
 coords=[]
 def points(v):
  if isinstance(v,list) and len(v)>=2 and all(isinstance(x,(int,float)) for x in v[:2]):coords.append(v[:2])
  elif isinstance(v,list):
   for x in v:points(x)
 points(row.get('the_geom',{}).get('coordinates',[]))
 lng=sum(p[0] for p in coords)/len(coords) if coords else None;lat=sum(p[1] for p in coords)/len(coords) if coords else None
 if lat is not None and not (37<lat<41 and -97<lng<-92):lat=lng=None
 common=dict(county=county,parcel=apn[2:],effectiveAt=asof,recordedAt=asof,sourceUrl=LIVE,match='exact_parcel',deleted=False)
 result=[dict(common,recordId='inventory:'+apn,payload=dict(kind='inventory',address=address,units=units,residential=residential,newConstruction=None,lat=lat,lng=lng,aliases=[],buildingCount=None))]
 owner=' '.join((row.get('own_name') or '').split())
 if owner:result.append(dict(common,recordId='owner:'+apn,payload=dict(kind='ownership',owner=owner[:300],ownerType=owner_type(owner),transferType='snapshot',price=None,purchasedOn=None,rentalVerified=None)))
 return result

def main():
 os.umask(0o077);root=Path(sys.argv[1]);root.mkdir(parents=True,exist_ok=True);session=requests.Session();last=0
 def get(path,params=None):
  nonlocal last
  time.sleep(max(0,1.3-(time.monotonic()-last)));last=time.monotonic()
  r=session.get(BASE+path,params=params,timeout=(10,60),allow_redirects=False)
  r.raise_for_status()
  if len(r.content)>32*1024**2:raise ValueError('Page exceeds bound')
  return r.json()
 version=root/'capture';version.mkdir(exist_ok=True)
 if (version/'receipt.json').exists():
  print((version/'receipt.json').read_text(),flush=True);return
 state=version/'capture.json'
 if state.exists():capture=json.loads(state.read_text())
 else:
  capture={'asOf':datetime.now(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00','Z')}
  state.write_text(json.dumps(capture))
 asof=capture['asOf']
 def live(params=None):
  nonlocal last
  time.sleep(max(0,1.3-(time.monotonic()-last)));last=time.monotonic()
  r=session.get(LIVE+('/query' if params else ''),params=params or {'f':'json'},timeout=(10,60),allow_redirects=False);r.raise_for_status()
  if len(r.content)>32*1024**2:raise ValueError('Page exceeds bound')
  d=r.json()
  if 'error' in d:raise ValueError('City service error: '+str(d['error']))
  return d
 meta=live();(version/'metadata.json').write_text(json.dumps(meta))
 total=live({'f':'json','where':'1=1','returnCountOnly':'true'})['count']
 read=0;ids=set()
 for offset in range(0,total,2000):
  file=version/f'page-{offset:09}.json'
  if file.exists():rows=json.loads(file.read_text())
  else:
   page=live({'f':'json','where':'1=1','outFields':'OBJECTID,APN,KIVAPIN,ADDRESS,OWN_NAME,LANDUSECODE,LAST_EDITED_DATE','returnGeometry':'true','outSR':4326,'geometryPrecision':6,'maxAllowableOffset':0.00001,'resultRecordCount':2000,'resultOffset':offset,'orderByFields':'OBJECTID ASC'})
   rows=[dict({k.lower():v for k,v in f['attributes'].items()},the_geom={'coordinates':f.get('geometry',{}).get('rings',[])}) for f in page['features']]
   temp=file.with_suffix('.partial');temp.write_text(json.dumps(rows));temp.replace(file)
  if len(rows)!=min(2000,total-offset):raise ValueError('Count changed or truncated page; no import')
  for row in rows:
   if row['objectid'] in ids:raise ValueError('Duplicate pagination identity; restart capture')
   ids.add(row['objectid'])
  read+=len(rows)
  if offset%20000==0:print(json.dumps({'downloaded':read,'total':total}),flush=True)
 if live({'f':'json','where':'1=1','returnCountOnly':'true'})['count']!=total:raise ValueError('Inventory count changed during capture; start a fresh directory')
 # Grouping prevents duplicate geometries from becoming duplicate homes.
 db=sqlite3.connect(':memory:');db.execute('CREATE TABLE parcels(apn TEXT PRIMARY KEY,row TEXT,ambiguous INT DEFAULT 0)')
 skipped=0;duplicates=0
 for file in sorted(version.glob('page-*.json')):
  for row in json.loads(file.read_text()):
   if not canonical(row,asof):skipped+=1;continue
   apn=row['apn'];prior=db.execute('SELECT row FROM parcels WHERE apn=?',(apn,)).fetchone()
   if prior:
    duplicates+=1;p=json.loads(prior[0])
    if any(p.get(k)!=row.get(k) for k in ['address','own_name','landusecode']):db.execute('UPDATE parcels SET ambiguous=1 WHERE apn=?',(apn,))
   else:db.execute('INSERT INTO parcels(apn,row) VALUES(?,?)',(apn,json.dumps(row)))
 output=version/'canonical.jsonl';counts={};observations=0
 with output.open('w') as out:
  for raw,ambiguous in db.execute('SELECT row,ambiguous FROM parcels ORDER BY apn'):
   if ambiguous:skipped+=1;continue
   events=canonical(json.loads(raw),asof);counts[events[0]['county']]=counts.get(events[0]['county'],0)+1
   for event in events:out.write(json.dumps(event)+'\n');observations+=1
 receipt={'source':LIVE,'asOf':asof,'retrievedAt':datetime.now(timezone.utc).isoformat(),'rows':read,'propertiesByCounty':counts,'observations':observations,'duplicateRows':duplicates,'skippedMissingOrAmbiguous':skipped,'sha256':hashlib.sha256(output.read_bytes()).hexdigest(),'canonical':str(output),'completeCountyInventory':False}
 (version/'receipt.json').write_text(json.dumps(receipt,indent=2));print(json.dumps(receipt),flush=True)
if __name__=='__main__':main()
