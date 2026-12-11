#!/usr/bin/env python3
"""Private local-replica snapshot. No provider requests, prices or inferred debt."""
import argparse,csv,hashlib,importlib.util,json,os,re,sqlite3
from pathlib import Path
spec=importlib.util.spec_from_file_location('replica',Path(__file__).with_name('mls-replica.py'));m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
def collect(replica,crosswalk,asof,city_crosswalk=None):
 def index(path):
  result={}
  if path:
   with open(path,newline='') as f:
    for r in csv.DictReader(f):result.setdefault((r['county'],m.key(r['address'])),set()).add(r['county']+':'+r['parcel'])
  return result
 cross,city=index(crosswalk),index(city_crosswalk);rows=[];total=0
 def parcel_key(county,value):
  value=re.sub('[^A-Z0-9]','',str(value or '').upper())
  if county=='29047' and len(value)==16 and value.endswith('01'):value=value[:14]
  if county=='20103' and len(value)==18 and value.startswith('052'):value=value[3:]
  return value
 parcels={}
 for (county,_),ids in cross.items():
  for ident in ids:parcels.setdefault((county,parcel_key(county,ident.split(':',1)[1])),set()).add(ident)
 with sqlite3.connect(Path(replica).resolve().as_uri()+'?mode=ro',uri=True) as db:
  for ident,raw in db.execute('SELECT id,payload FROM properties ORDER BY id'):
   total+=1;p=json.loads(raw)
   if p.get('MlgCanView') is not True:continue
   county=m.COUNTIES.get((p.get('StateOrProvince'),p.get('CountyOrParish','').removesuffix(' County')))
   if not county:continue
   address=' '.join(str(p.get(k) or '') for k in ['StreetNumber','StreetDirPrefix','StreetName','StreetSuffix','StreetDirSuffix','UnitNumber']).strip()
   key=(county,m.key(address));matches=cross.get(key,set());prior=city.get(key,set())
   selected=next(iter(matches)) if len(matches)==1 else next(iter(prior)) if len(prior)==1 and prior.issubset(matches) else None
   apn=parcels.get((county,parcel_key(county,p.get('ParcelNumber'))),set()) if p.get('ParcelNumber') else set()
   if apn:
    if len(apn)==1 and (not matches or apn.issubset(matches)):selected=next(iter(apn))
    else:selected=None
    matches=matches|apn
   fingerprint=hashlib.sha256(json.dumps([county,key[1],p.get('ParcelNumber'),sorted(matches)],separators=(',',':')).encode()).hexdigest()
   rows.append(dict(id=str(ident),county=county,address=address,status=p.get('StandardStatus') or 'Unknown',closedOn=(p.get('CloseDate') or '')[:10] or None,listedOn=(p.get('ListingContractDate') or '')[:10] or None,propertyId=selected,candidates=sorted(matches)[:20],fingerprint=fingerprint))
 if total==0:raise ValueError('Empty replica; keep last good snapshot')
 return dict(checkedAt=asof,replicaRows=total,listings=rows)
def main():
 p=argparse.ArgumentParser()
 for name in ['replica','crosswalk','receipt','output']:p.add_argument('--'+name,required=True)
 p.add_argument('--city-crosswalk');p.add_argument('--inventory-revision',default='');a=p.parse_args();os.umask(0o077)
 receipt=json.loads(Path(a.receipt).read_text())
 if receipt.get('state')!='complete':raise ValueError('Incomplete replica')
 result=collect(a.replica,a.crosswalk,receipt['finishedAt'],a.city_crosswalk);result['inventoryRevision']=a.inventory_revision
 target=Path(a.output);temp=target.with_suffix('.tmp');temp.write_text(json.dumps(result));temp.replace(target)
 print(json.dumps({'eligible':len(result['listings']),'matched':sum(bool(r['propertyId']) for r in result['listings'])}))
if __name__=='__main__':main()
