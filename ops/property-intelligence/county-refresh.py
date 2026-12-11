#!/usr/bin/env python3
"""Count-reconciled weekly county/monthly MARC refresh, under the shared worker lock.
Keeps last-good files until capture, normalization, import and enrichment succeed.
Missing records are flagged for review, never converted to sales or retirements.
"""
import argparse,hashlib,importlib.util,json,os,sqlite3,subprocess,sys,requests
from datetime import datetime,timezone,timedelta
from pathlib import Path
from zoneinfo import ZoneInfo
OPS=Path(__file__).resolve().parent;ROOT=Path('/home/jelly/property-intelligence')
NODE=['node','--import','tsx',str(OPS/'cli.ts')]
spec=importlib.util.spec_from_file_location('capture',OPS/'arcgis-capture.py');capture=importlib.util.module_from_spec(spec);spec.loader.exec_module(capture)
def load(path):return json.loads(path.read_text())
def save(path,value):
 tmp=path.with_suffix('.tmp');tmp.write_text(json.dumps(value));tmp.replace(path)
def run(args):subprocess.run(args,check=True)
def fingerprint(row):return hashlib.sha256(json.dumps(row,sort_keys=True,separators=(',',':')).encode()).hexdigest()
def record_fingerprint(row):
 return fingerprint([row['payload'],row.get('effectiveAt') if 'marc2.org' in row.get('sourceUrl','') else None])
def delta(previous,current,target,observed):
 db=sqlite3.connect(':memory:');db.execute('CREATE TABLE old(id TEXT PRIMARY KEY,hash TEXT)')
 with previous.open() as f:
  for line in f:
   r=json.loads(line);db.execute('INSERT OR REPLACE INTO old VALUES(?,?)',(r['recordId'],record_fingerprint(r)))
 count=0;seen=set()
 with current.open() as inp,target.open('w') as out:
  for line in inp:
   r=json.loads(line);seen.add(r['recordId']);prior=db.execute('SELECT hash FROM old WHERE id=?',(r['recordId'],)).fetchone()
   if not prior or prior[0]!=record_fingerprint(r):
    r['recordedAt']=observed;out.write(json.dumps(r)+'\n');count+=1
 missing=[r[0] for r in db.execute('SELECT id FROM old') if r[0] not in seen];db.close()
 return {'changed':count,'missing':missing,'observedAt':observed}
def enrichment(root,target):
 db=sqlite3.connect(root/'metro.sqlite3');receipts={k:json.loads(v) for k,v in db.execute('SELECT * FROM receipt')};count=0
 with target.open('w') as out:
  for source,ident,county,key,raw,parcel in db.execute('SELECT r.*,p.property_parcel FROM raw_record r LEFT JOIN parcel p ON p.county=r.county AND p.parcel_key=r.parcel_key ORDER BY r.source,r.row_id'):
   a=json.loads(raw);r=receipts[source];payload={};source_date=None
   if source=='jackson-assessor-stable':payload=dict(yearBuilt=a.get('year_built'),landUse=a.get('landuse_cd_descr'),assessedValue=a.get('Assessed_Value_Total'),assessorMarketValue=a.get('Market_Value_Total'),assessmentYear=a.get('tax_year'),ownerSnapshot=a.get('owner_info'))
   elif source=='marc-regional-parcels':
    payload=dict(yearBuilt=a.get('YearBuilt'),landUse=a.get('EX_LandUse'))
    if a.get('DataDate'):source_date=datetime.fromtimestamp(a['DataDate']/1000,timezone.utc).isoformat()
   elif source=='clay-parcels':payload=dict(ownerSnapshot=' '.join(str(a.get(k) or '') for k in ['current_owner','co_owner']).strip())
   elif source=='leavenworth-parcels':
    if a.get('Secured') not in [None,'','N','No','NO',0,'0',False,'False','false']:payload={'protected':True};parcel=None
    else:payload=dict(appraisedValue=a.get('RP_AprTot'),landUse=a.get('LBCS'))
   payload['sourceUrl']=r['source']
   row=dict(sourceId=source,recordId=ident,propertyId=county+':'+parcel if county and parcel else None,fingerprint=fingerprint([payload,source_date,parcel]),sourceDate=source_date,observedAt=r['observedAt'],retrievedAt=r['observedAt'],payload=payload)
   out.write(json.dumps(row)+'\n');count+=1
 db.close();return count

def main():
 p=argparse.ArgumentParser();p.add_argument('--force',action='store_true');p.add_argument('--weekly',action='store_true');p.add_argument('--baseline-enrichment',action='store_true');a=p.parse_args();os.umask(0o077)
 statefile=ROOT/'county-refresh.json';state=load(statefile) if statefile.exists() else {};marker=load(ROOT/'metro-baseline.json');old=Path(state.get('directory',marker['directory']));now=datetime.now(timezone.utc);local=now.astimezone(ZoneInfo('America/Chicago'))
 if a.baseline_enrichment:
  target=old/'enrichment.jsonl';print(json.dumps({'enrichmentRows':enrichment(old,target)}),flush=True);run(NODE+['enrichment',str(target)]);return
 sunday=(local-timedelta(days=(local.weekday()+1)%7)).replace(hour=2,minute=0,second=0,microsecond=0)
 if sunday>local:sunday-=timedelta(days=7)
 weekly=a.weekly or state.get('weeklyDue')!=sunday.isoformat()
 if not state.get('month'):
  previous_marc=load(old/'marc-regional-parcels'/'receipt.json')
  state['month']=datetime.fromisoformat(previous_marc['capturedAt'].replace('Z','+00:00')).astimezone(ZoneInfo('America/Chicago')).strftime('%Y-%m')
 month_due=local.replace(day=1,hour=3,minute=0,second=0,microsecond=0)
 monthly=not a.weekly and local>=month_due and state.get('month')!=local.strftime('%Y-%m')
 if not(a.force or weekly or monthly):return
 root=ROOT/'deliveries'/('county-refresh-'+local.strftime('%Y-%m-%d'));root.mkdir(parents=True,exist_ok=True)
 configs=load(OPS/'county-capture-sources.json')
 marc=next(c for c in configs if c['id']=='marc-regional-parcels')
 metadata=requests.get(marc['url'],params={'f':'json'},timeout=(10,45));metadata.raise_for_status();description=metadata.json()
 if 'error' in description:raise ValueError('MARC metadata access failed')
 save(root/'marc-weekly-metadata.json',{'retrievedAt':now.isoformat(),'metadata':description,'sha256':fingerprint(description)})
 for config in configs:
  name='jackson-assessor-stable' if config['id']=='jackson-assessor' else config['id'];target=root/name
  if config['id']!='marc-regional-parcels' or monthly or a.force:capture.capture(config,target)
  elif not target.exists():target.symlink_to(old/name,target_is_directory=True)
 for name in ['marc-counties.json']:
  if not(root/name).exists():(root/name).symlink_to(old/name)
 baseline=Path(load(ROOT/'public-sync.json')['baseline'])/'canonical.jsonl'
 if not(root/'normalization-receipt.json').exists():run([sys.executable,str(OPS/'metro-normalize.py'),str(root),str(baseline)])
 report=delta(old/'canonical.jsonl',root/'canonical.jsonl',root/'delta.jsonl',now.isoformat())
 save(root/'change-review.json',report)
 if report['changed']:
  run(NODE+['import','metro-public-records-internal',str(root/'delta.jsonl')]);run(NODE+['verify-import','metro-public-records-internal',str(root/'delta.jsonl')])
 run([sys.executable,str(OPS/'geography.py'),str(root),str(root/'geography.jsonl')]);run(NODE+['geography',str(root/'geography.jsonl')])
 enrichment(root,root/'enrichment.jsonl');run(NODE+['enrichment',str(root/'enrichment.jsonl')]);run(NODE+['work'])
 state.update(directory=str(root),checkedAt=now.isoformat(),changed=report['changed'],missingForReview=len(report['missing']),week=local.strftime('%G-%V'),weeklyDue=sunday.isoformat())
 if monthly or a.force:state['month']=local.strftime('%Y-%m')
 save(statefile,state);newmarker=load(root/'normalization-receipt.json');newmarker['directory']=str(root);save(ROOT/'metro-baseline.json',newmarker)
 run(NODE+['health','county-refresh','complete',json.dumps({k:v for k,v in state.items() if k!='directory'})])
 print(json.dumps(state),flush=True)
if __name__=='__main__':
 try:
  main()
 except Exception as error:
  subprocess.run(NODE+['health','county-refresh','failed',type(error).__name__],check=False)
  raise
