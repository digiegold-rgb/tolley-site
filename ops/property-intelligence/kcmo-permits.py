#!/usr/bin/env python3
"""Join issued renovation permits by the city's unique KIVAPIN, never by guessed county."""
import importlib.util,json,os,sys,time
from datetime import datetime,timezone,timedelta
from pathlib import Path
import requests
spec=importlib.util.spec_from_file_location('kcmo',Path(__file__).with_name('kcmo-public.py'));m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
def main():
 os.umask(0o077);baseline=Path(sys.argv[1]);outdir=Path(sys.argv[2]);outdir.mkdir(parents=True,exist_ok=True)
 allowed=set()
 with (baseline/'canonical.jsonl').open() as f:
  for line in f:
   event=json.loads(line)
   if event['payload']['kind']=='inventory' and not event.get('deleted'):allowed.add((event['county'],event['parcel']))
 lookup={}
 for page in sorted(baseline.glob('page-*.json')):
  for r in json.loads(page.read_text()):
   apn=r.get('apn') or '';county=m.COUNTIES.get(apn[:2]);pin=r.get('kivapin')
   if county and pin and (county,apn[2:]) in allowed:lookup.setdefault(str(pin),set()).add((county,apn[2:]))
 s=requests.Session();meta=s.get('https://data.kcmo.org/api/views/w8jz-wjgn.json',timeout=(10,30));meta.raise_for_status();meta=meta.json();asof=datetime.fromtimestamp(meta['rowsUpdatedAt'],timezone.utc).isoformat(timespec='milliseconds').replace('+00:00','Z')
 (outdir/'metadata.json').write_text(json.dumps(meta));start=(datetime.now(timezone.utc)-timedelta(days=365)).date().isoformat();rows=[]
 for offset in range(0,20000,2000):
  time.sleep(1.3)
  params={'$select':'permit_number,main_address_line1,main_parcel_number,issue_date,work_class','$where':f"permit_type = 'CPPU - Building (Residential)' AND issue_date >= '{start}T00:00:00' AND (work_class like '%Remodel%' OR work_class like '%Repair%' OR work_class like '%Addition%')",'$order':'permit_number ASC','$limit':2000,'$offset':offset}
  resp=s.get('https://data.kcmo.org/resource/w8jz-wjgn.json',params=params,timeout=(10,30));resp.raise_for_status();page=resp.json();(outdir/f'page-{offset}.json').write_text(json.dumps(page));rows.extend(page)
  if len(page)<2000:break
 else:raise ValueError('Permit page cap reached; no incomplete publish')
 matched=review=0
 with (outdir/'canonical.jsonl').open('w') as out:
  for row in rows:
   matches=lookup.get(str(row.get('main_parcel_number')),set())
   if len(matches)!=1 or not row.get('issue_date'):review+=1;continue
   county,parcel=next(iter(matches));issued=row['issue_date'][:10]+'T00:00:00.000Z'
   event={'recordId':row['permit_number'],'county':county,'parcel':parcel,'effectiveAt':issued,'recordedAt':asof,'sourceUrl':'https://data.kcmo.org/Development/City-Issued-Permits/w8jz-wjgn','match':'exact_parcel','deleted':False,'payload':{'kind':'permit','permitId':row['permit_number'],'work':row.get('work_class') or 'Residential alteration','status':'issued'}}
   out.write(json.dumps(event)+'\n');matched+=1
 receipt={'asOf':asof,'matched':matched,'review':review,'rows':len(rows),'windowStart':start,'note':'Issued-record history, not proof a project remains open or is complete.'};(outdir/'receipt.json').write_text(json.dumps(receipt));print(json.dumps(receipt))
if __name__=='__main__':main()
