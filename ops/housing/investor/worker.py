#!/usr/bin/env python3
"""Email mandate -> bounded MLS/area screen -> private T-Agent report. No outreach."""
import argparse,fcntl,json,os,time
from pathlib import Path
import requests
from sources import collect,save,utc
from research import replica,make_report,county

def main():
    ap=argparse.ArgumentParser();ap.add_argument('--base',default=str(Path.home()/'mls-grid'));ap.add_argument('--api',default='https://www.tolley.io');ap.add_argument('--profiles-file');ap.add_argument('--no-publish',action='store_true');args=ap.parse_args()
    base=Path(args.base);private=base/'investor';private.mkdir(mode=0o700,parents=True,exist_ok=True)
    if (base/'state/API-PAUSED.json').exists():
        raise RuntimeError('MLS refresh is paused; investor research will not publish a fresh report')
    with (private/'worker.lock').open('a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        session=requests.Session()
        if args.profiles_file:profiles=json.loads(Path(args.profiles_file).read_text())['profiles']
        else:
            r=session.get(args.api+'/api/svc/buyer-profiles',headers={'Authorization':'Bearer '+os.environ['LEAD_SERVICE_TOKEN']},timeout=30,allow_redirects=False);r.raise_for_status();profiles=r.json()['profiles']
        profiles=[p for p in profiles if p.get('researchMandate',{}).get('eligible')]
        if len(profiles)>20:raise ValueError('Research capacity exceeded')
        rows,run=replica(base);zips={str(p.get('PostalCode',''))[:5] for p in rows if county(p) and len(str(p.get('PostalCode',''))[:5])==5}
        path=private/'area-evidence.json'
        if profiles and (not path.exists() or time.time()-path.stat().st_mtime>86400):save(path,collect(zips,private/'public-cache'))
        evidence=json.loads(path.read_text()) if profiles else {}
        completed=[]
        for profile in profiles:
            report=make_report(profile,rows,run,evidence)
            save(private/(profile['leadId']+'.json'),report)
            if not args.no_publish:
                r=session.post(args.api+'/api/svc/investor-research',json=report,headers={'Authorization':'Bearer '+os.environ['INVESTOR_RESEARCH_TOKEN']},timeout=40,allow_redirects=False)
                if r.status_code==409:completed.append({'leadId':profile['leadId'],'state':'criteria_changed'});continue
                if not r.ok:raise RuntimeError('Report publication failed: HTTP '+str(r.status_code))
            completed.append({'leadId':profile['leadId'],'state':report['status'],'candidates':len(report['candidates'])})
        save(private/'latest-run.json',{'at':utc(),'state':'complete','reports':completed});print(json.dumps({'state':'complete','reports':completed}))
if __name__=='__main__':main()
