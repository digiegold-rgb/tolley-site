#!/usr/bin/env python3
"""Resumable, paced public ArcGIS capture. Immutable pages and reconciled IDs.
Usage: arcgis-capture.py CONFIG_JSON OUTPUT_DIRECTORY
No private APIs, auth tokens, MLS requests, or inferred property facts.
"""
import hashlib,json,os,sys,time
from pathlib import Path
from datetime import datetime,timezone
import requests

def capture(config, root):
 os.umask(0o077);root=Path(root);root.mkdir(parents=True,exist_ok=True)
 if (root/'receipt.json').exists():
  if json.loads((root/'capture.json').read_text())['config']!=config:raise ValueError('Capture configuration changed')
  return json.loads((root/'receipt.json').read_text())
 url=config['url'];session=requests.Session();last=0
 def request(suffix,params):
  nonlocal last
  for attempt in range(4):
   time.sleep(max(0,1.5-(time.monotonic()-last)));last=time.monotonic()
   try:
    r=session.get(url+suffix,params=params,timeout=(10,45),allow_redirects=False)
    if r.status_code in (401,403,429):raise PermissionError('Source access/rate hold: '+str(r.status_code))
    r.raise_for_status()
    if len(r.content)>32*1024**2:raise ValueError('Page exceeds 32 MiB')
    d=r.json()
    if 'error' in d:raise ValueError(str(d['error']))
    return d
   except (requests.RequestException,) as e:
    if attempt==3:raise
    time.sleep(2**attempt)
 state=root/'capture.json'
 if state.exists():
  saved=json.loads(state.read_text())
  if saved['config']!=config:raise ValueError('Capture configuration changed')
 else:
  saved={'config':config,'observedAt':datetime.now(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00','Z')}
  state.write_text(json.dumps(saved))
 meta=request('',{'f':'json'});(root/'metadata.json').write_text(json.dumps(meta))
 oid=config.get('identityField') or next(f['name'] for f in meta['fields'] if f['type']=='esriFieldTypeOID')
 where=config.get('where','1=1');common={'f':'json','where':where}
 count=request('/query',dict(common,returnCountOnly='true'))['count']
 size=min(2000,meta.get('maxRecordCount',1000));seen=set();digest=hashlib.sha256()
 for offset in range(0,count,size):
  path=root/f'page-{offset:09}.json'
  if path.exists():d=json.loads(path.read_text())
  else:
   d=request('/query',dict(common,outFields=config.get('fields','*'),returnGeometry=str(config.get('geometry',False)).lower(),outSR=4326,geometryPrecision=6,maxAllowableOffset=0.00002,resultOffset=offset,resultRecordCount=size,orderByFields=oid+' ASC'))
   if 'features' not in d:raise ValueError('Missing features')
   tmp=path.with_suffix('.partial');tmp.write_text(json.dumps(d));tmp.replace(path)
  rows=d['features']
  if len(rows)!=min(size,count-offset):raise ValueError('Truncated or changing source; capture not reconciled')
  for row in rows:
   identity=row['attributes'][oid]
   if identity in seen:raise ValueError('Duplicate object ID; pagination not stable')
   seen.add(identity)
  digest.update(path.read_bytes())
  if offset%20000==0:print(json.dumps({'source':config['id'],'downloaded':len(seen),'expected':count}),flush=True)
 if request('/query',dict(common,returnCountOnly='true'))['count']!=count:raise ValueError('Source count changed; use a fresh capture directory')
 receipt={'source':url,'id':config['id'],'observedAt':saved['observedAt'],'capturedAt':datetime.now(timezone.utc).isoformat(),'sourceCount':count,'uniqueObjectIds':len(seen),'pagesSha256':digest.hexdigest(),'reconciled':True,'completeCountyInventory':False,'note':'Source rows are not necessarily unique current homes. Canonical parcel reconciliation is separate.'}
 (root/'receipt.json').write_text(json.dumps(receipt,indent=2));return receipt
if __name__=='__main__':print(json.dumps(capture(json.loads(Path(sys.argv[1]).read_text()),sys.argv[2])),flush=True)
