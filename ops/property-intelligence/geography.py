#!/usr/bin/env python3
"""Export only documented situs city/ZIP from already captured county snapshots."""
import json,sqlite3,sys,re
from pathlib import Path
def export(root,target):
 db=sqlite3.connect('file:'+str(root/'metro.sqlite3')+'?mode=ro',uri=True)
 receipts={k:json.loads(v) for k,v in db.execute('SELECT * FROM receipt')};count=0
 with target.open('w') as out:
  for source,county,raw,parcel in db.execute("SELECT r.source,r.county,r.attributes,p.property_parcel FROM raw_record r JOIN parcel p ON p.county=r.county AND p.parcel_key=r.parcel_key WHERE r.source IN ('jackson-assessor-stable','clay-parcels')"):
   a=json.loads(raw);city=str(a.get('situs_city') or '').strip() or None;postal=str(a.get('situs_zip') or '').strip();postal=postal[:5] if re.fullmatch(r'\d{5}(-?\d{4})?',postal) else None
   if not city and not postal:continue
   out.write(json.dumps(dict(property_id=county+':'+parcel,city=city,postal_code=postal,source_id=source,observed_at=receipts[source]['observedAt'],source_url=receipts[source]['source']))+'\n');count+=1
 db.close();return count
if __name__=='__main__':print(json.dumps({'rows':export(Path(sys.argv[1]),Path(sys.argv[2]))}))
