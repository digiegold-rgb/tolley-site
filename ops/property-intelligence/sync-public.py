#!/usr/bin/env python3
"""Scheduled county-file imports and local MLS suppression, under the worker flock.
No provider token; county HTTP is confined to the reviewed public collectors.
"""
import csv,json,os,subprocess,sys
from datetime import datetime,timezone
from pathlib import Path
ROOT=Path('/home/jelly/property-intelligence');OPS=Path(__file__).resolve().parent
NODE=['node','--import','tsx',str(OPS/'cli.ts')]
def run(args):subprocess.run(args,check=True,timeout=3300)
def load(path):return json.loads(path.read_text()) if path.exists() else {}
def save(path,value):
 temp=path.with_suffix('.tmp');temp.write_text(json.dumps(value));temp.replace(path)
def retractions(old,new,target,asof):
 seen=set()
 with new.open() as f:
  for line in f:
   e=json.loads(line)
   if not e.get('deleted'):seen.add(e['recordId'])
 count=0
 with target.open('w') as out:
  if old and old.exists():
   with old.open() as f:
    for line in f:
     e=json.loads(line)
     if e.get('parcel') and e['recordId'] not in seen and not e.get('deleted'):
      e.update(deleted=True,recordedAt=asof,effectiveAt=asof);out.write(json.dumps(e)+'\n');count+=1
 return count
def import_file(source,file):
 run(NODE+['import',source,str(file)])
 run(NODE+['verify-import',source,str(file)])
def main():
 os.umask(0o077);now=datetime.now(timezone.utc);statefile=ROOT/'public-sync.json';state=load(statefile)
 baseline=Path(state.get('baseline',''))
 if not state.get('baseline') or (now-datetime.fromisoformat(state['baselineCheckedAt'])).total_seconds()>7*86400:
  directory=ROOT/'deliveries'/('kcmo-'+now.strftime('%Y-%m-%d'));run([sys.executable,str(OPS/'kcmo-public.py'),str(directory)])
  current=directory/'capture';receipt=load(current/'receipt.json');import_file('kcmo-live-parcels',current/'canonical.jsonl')
  removed=current/'removed.jsonl'
  if retractions(baseline/'canonical.jsonl' if state.get('baseline') else None,current/'canonical.jsonl',removed,receipt['asOf']):import_file('kcmo-live-parcels',removed)
  with (current/'canonical.jsonl').open() as inp,(current/'crosswalk.csv').open('w') as out:
   w=csv.writer(out);w.writerow(['county','parcel','address'])
   for line in inp:
    e=json.loads(line)
    if e['payload']['kind']=='inventory' and not e.get('deleted'):w.writerow([e['county'],e['parcel'],e['payload']['address']])
  baseline=current;state.update(baseline=str(current),baselineCheckedAt=now.isoformat());save(statefile,state)
 if state.get('permitDay')!=now.date().isoformat():
  directory=ROOT/'deliveries'/('kcmo-permits-'+now.strftime('%Y-%m-%d'));run([sys.executable,str(OPS/'kcmo-permits.py'),str(baseline),str(directory)])
  import_file('kcmo-issued-renovations',directory/'canonical.jsonl');state['permitDay']=now.date().isoformat();save(statefile,state)
 # County expansion must participate in suppression, even when the MLS receipt
 # hasn't changed since the new inventory was imported. Export once per baseline.
 metro=load(ROOT/'metro-baseline.json');inventory_revision=state.get('baselineCheckedAt','')+':'+metro.get('canonicalSha256','')
 crosswalk=Path(state.get('fullCrosswalk',str(baseline/'crosswalk.csv')))
 if state.get('crosswalkRevision')!=inventory_revision or not crosswalk.exists():
  crosswalk=ROOT/'deliveries'/('full-crosswalk-'+now.strftime('%Y%m%dT%H%M%S%f')+'.csv')
  run(NODE+['crosswalk',str(crosswalk)])
  state.update(fullCrosswalk=str(crosswalk),crosswalkRevision=inventory_revision);save(statefile,state)
 receipt=load(Path('/home/jelly/mls-grid/state/latest-run.json'))
 if receipt.get('state')=='complete' and (receipt.get('finishedAt')!=state.get('mlsCheckedAt') or state.get('mlsInventoryRevision')!=inventory_revision):
  target=ROOT/'deliveries/mls-exclusions.json'
  run([sys.executable,str(OPS/'replica-exclusions.py'),'--replica','/home/jelly/mls-grid/state/listings.sqlite3','--receipt','/home/jelly/mls-grid/state/latest-run.json','--crosswalk',str(crosswalk),'--city-crosswalk',str(baseline/'crosswalk.csv'),'--inventory-revision',inventory_revision,'--output',str(target)])
  run(NODE+['exclusions',str(target)]);state['mlsCheckedAt']=receipt['finishedAt'];state['mlsInventoryRevision']=inventory_revision;save(statefile,state)
 if receipt.get('state')=='complete':
  target=ROOT/'deliveries/mls-research.json'
  run([sys.executable,str(OPS/'replica-research.py'),'--replica','/home/jelly/mls-grid/state/listings.sqlite3','--receipt','/home/jelly/mls-grid/state/latest-run.json','--crosswalk',str(crosswalk),'--city-crosswalk',str(baseline/'crosswalk.csv'),'--inventory-revision',inventory_revision,'--output',str(target)])
  run(NODE+['research',str(target)]);state.update(researchCheckedAt=receipt['finishedAt'],researchRevision=inventory_revision);save(statefile,state)
 run(NODE+['work'])
if __name__=='__main__':main()
