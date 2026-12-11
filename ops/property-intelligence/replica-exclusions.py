#!/usr/bin/env python3
"""Local, suppression-only matching; no network, provider token or listing export."""
import argparse,csv,importlib.util,json,os,sqlite3
from pathlib import Path
spec=importlib.util.spec_from_file_location('replica',Path(__file__).with_name('mls-replica.py'));m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
def collect(replica,crosswalk,asof,city_crosswalk=None):
 cross={}
 with open(crosswalk,newline='') as f:
  for row in csv.DictReader(f):cross.setdefault((row['county'],m.key(row['address'])),set()).add(row['parcel'])
 city={}
 if city_crosswalk:
  with open(city_crosswalk,newline='') as f:
   for row in csv.DictReader(f):city.setdefault((row['county'],m.key(row['address'])),set()).add(row['parcel'])
 source=sqlite3.connect(Path(replica).resolve().as_uri()+'?mode=ro',uri=True);ids=set();review=0;rows=0
 for (raw,) in source.execute('SELECT payload FROM properties'):
  rows+=1;p=json.loads(raw)
  if p.get('MlgCanView') is not True:continue
  if p.get('StandardStatus') not in ['Active','Coming Soon','Pending','Active Under Contract','Hold']:continue
  county=m.COUNTIES.get((p.get('StateOrProvince'),p.get('CountyOrParish','').removesuffix(' County')))
  if not county:continue
  address=' '.join(str(p.get(k) or '') for k in ['StreetNumber','StreetDirPrefix','StreetName','StreetSuffix','StreetDirSuffix','UnitNumber'])
  matches=cross.get((county,m.key(address)),set())
  if len(matches)==1:ids.add(county+':'+next(iter(matches)))
  else:
   review+=1
   # An older regional duplicate must not erase an independently unique city match.
   prior=city.get((county,m.key(address)),set())
   if len(prior)==1 and prior.issubset(matches):ids.add(county+':'+next(iter(prior)))
 source.close();return {'checkedAt':asof,'propertyIds':sorted(ids),'review':review,'replicaRows':rows}
def main():
 parser=argparse.ArgumentParser();
 for name in ['replica','crosswalk','receipt','output']:parser.add_argument('--'+name,required=True)
 parser.add_argument('--city-crosswalk');parser.add_argument('--inventory-revision')
 a=parser.parse_args();os.umask(0o077);receipt=json.loads(Path(a.receipt).read_text())
 if receipt.get('state')!='complete':raise ValueError('Replica cycle incomplete; preserving previous suppression')
 result=collect(a.replica,a.crosswalk,receipt['finishedAt'],a.city_crosswalk)
 if a.inventory_revision:result['inventoryRevision']=a.inventory_revision
 Path(a.output).write_text(json.dumps(result));print(json.dumps({k:v if k!='propertyIds' else len(v) for k,v in result.items()}))
if __name__=='__main__':main()
