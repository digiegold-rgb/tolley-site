"""Publish bounded private MLS context; no enrichment, owner contacts or outreach."""
import json,os,sqlite3
from pathlib import Path
from datetime import datetime,timezone
import requests
BASE=Path.home()/'mls-grid'
def utc(value):return datetime.fromisoformat(value.replace('Z','+00:00')).astimezone(timezone.utc).isoformat().replace('+00:00','Z')
def snapshot(base=BASE,now=None):
    now=now or datetime.now(timezone.utc)
    report=json.loads((base/'stale/stale-leads-latest.json').read_text())
    run=json.loads((base/'state/latest-run.json').read_text())
    replica_at=utc(run.get('finishedAt') or run['startedAt']);report_at=utc(report['run']['generated_at'])
    replica_age=(now-datetime.fromisoformat(replica_at.replace('Z','+00:00'))).total_seconds()
    report_age=(now-datetime.fromisoformat(report_at.replace('Z','+00:00'))).total_seconds()
    fresh=run.get('state')=='complete' and 0<=replica_age<1800 and 0<=report_age<36*3600
    candidates=[]
    with sqlite3.connect('file:'+str(base/'state/listings.sqlite3')+'?mode=ro',uri=True) as db:
        for entry in report['leads']:
            city=entry.get('city','').strip().casefold()
            if city not in ['independence','kansas city']:continue
            row=db.execute('SELECT payload FROM properties WHERE id=?',(entry['id'],)).fetchone()
            value=json.loads(row[0]) if row else {}
            present=bool(row) and value.get('MlgCanView') is True
            candidates.append({'id':str(entry['id'])[:150],'address':entry['address'][:250] if present else 'Record no longer available',
                'city':'Independence' if city=='independence' else 'Kansas City','present':present,
                'status':value.get('StandardStatus','Unknown') if present else 'Unknown',
                'price':value.get('ListPrice') if present else None,
                'signals':[str(s)[:100] for s in entry.get('groups',[])[:6]] if present else [],
                'agent':str(value.get('ListAgentFullName') or '')[:200],
                'office':str(value.get('ListOfficeName') or '')[:200]})
            if len(candidates)==20:break
    return {'observedAt':now.isoformat().replace('+00:00','Z'),'reportAt':report_at,'replicaAt':replica_at,'status':'ready' if fresh else 'stale','candidates':candidates}
def main():
    value=snapshot()
    session=requests.Session();session.trust_env=False
    r=session.post('https://www.tolley.io/api/svc/seller-research',headers={'Authorization':'Bearer '+os.environ['LEAD_SERVICE_TOKEN']},json=value,timeout=30,allow_redirects=False)
    r.raise_for_status();print(json.dumps({'status':value['status'],'candidates':len(value['candidates'])}))
if __name__=='__main__':
    try:main()
    except Exception as e:print(json.dumps({'status':'failed','error':type(e).__name__}));raise SystemExit(1)
