"""Refresh the reviewed public rate artifact; does not commit, deploy or contact clients."""
import csv
from datetime import date, datetime, timezone
import hashlib
import io
import json
from pathlib import Path
import statistics
import urllib.request

URL='https://www.freddiemac.com/pmms/docs/PMMS_history.csv'
def aggregate(raw):
    groups={}
    for row in csv.DictReader(io.StringIO(raw.decode('utf-8-sig'))):
        try:
            observed=datetime.strptime(row['date'].strip(),'%m/%d/%Y').date()
            rate=float(row['pmms30'])
        except (ValueError,KeyError):
            continue
        if observed>date.today() or not 0<rate<30:
            raise ValueError('Invalid rate observation')
        groups.setdefault(observed.isoformat()[:7],[]).append((observed,rate))
    if len(groups)<500: raise ValueError('Incomplete historical archive')
    months={k:dict(low=min(r for _,r in v),mid=statistics.mean(r for _,r in v),high=max(r for _,r in v),readings=len(v),through=max(d for d,_ in v).isoformat()) for k,v in sorted(groups.items())}
    return dict(source=URL,retrievedAt=datetime.now(timezone.utc).isoformat(),sha256=hashlib.sha256(raw).hexdigest(),months=months)

if __name__=='__main__':
    with urllib.request.urlopen(URL,timeout=30) as response:raw=response.read(2_000_001)
    if len(raw)>2_000_000: raise ValueError('Archive exceeds size limit')
    result=aggregate(raw)
    path=Path(__file__).resolve().parents[3]/'lib/client-dossiers/pmms-monthly.json'
    temp=path.with_suffix('.tmp');temp.write_text(json.dumps(result,indent=2)+'\n');temp.replace(path)
    print(json.dumps({'months':len(result['months']),'latest':max(result['months']),'sha256':result['sha256']}))
