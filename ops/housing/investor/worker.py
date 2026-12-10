#!/usr/bin/env python3
"""Email mandate -> bounded MLS/area screen -> private T-Agent report. No outreach."""
import argparse,fcntl,json,os,time
from pathlib import Path
import requests
from sources import collect,save,utc
from research import replica,make_report,county,allowed

def supplement(rows,selected,cache,token):
    """Refresh only shortlisted listing IDs, retaining a strict property-field allowlist."""
    if not token:return rows
    allowed_fields=['YearBuilt','TaxAnnualAmount','AssociationFee','AssociationFeeFrequency','LivingArea','LivingAreaTotal','AboveGradeFinishedArea','HMS_TaxTotalAmount','LeaseAmountFrequency','LeaseTerm','HMS_LeaseOptions','Furnished']
    targets={c['mlsId'] for c in selected};by_id={p.get('ListingId'):p for p in rows};updates={}
    for ident in sorted(targets):
        if not ident.replace('-','').replace('_','').isalnum():continue
        p=by_id[ident];path=Path(cache)/(ident+'.json');data=None
        if path.exists() and time.time()-path.stat().st_mtime<1200:
            stored=json.loads(path.read_text())
            if stored.get('modifiedAt')==p.get('ModificationTimestamp'):data=stored if stored.get('cacheVersion')==2 else None
        if data is None:
            r=requests.get('https://api.mlsgrid.com/v2/Property',params={'$filter':"OriginatingSystemName eq 'hmls' and ListingId eq '"+ident+"'",'$top':1},headers={'Authorization':'Bearer '+token},timeout=(10,25));r.raise_for_status()
            found=r.json().get('value',[]);raw=found[0] if len(found)==1 else {}
            data={'cacheVersion':2,'checkedAt':utc(),'modifiedAt':p.get('ModificationTimestamp'),'present':bool(raw and allowed(raw) and raw.get('StandardStatus')=='Active' and raw.get('ListPrice')==p.get('ListPrice')),'fields':{k:raw[k] for k in allowed_fields if k in raw}}
            if 'TaxAnnualAmount' not in raw and raw.get('HMS_TaxTotalAmount') is not None:
                try:data['fields']['TaxAnnualAmount']=float(str(raw['HMS_TaxTotalAmount']).replace(',',''))
                except ValueError:pass
            save(path,data)
        updates[ident]=data
    return [({**p,**updates[p['ListingId']]['fields']} if p.get('ListingId') in updates else p) for p in rows if p.get('ListingId') not in updates or updates[p['ListingId']]['present']]

def main():
    ap=argparse.ArgumentParser();ap.add_argument('--base',default=str(Path.home()/'mls-grid'));ap.add_argument('--api',default='https://www.tolley.io');ap.add_argument('--profiles-file');ap.add_argument('--no-publish',action='store_true');args=ap.parse_args()
    base=Path(args.base);private=base/'investor';private.mkdir(mode=0o700,parents=True,exist_ok=True)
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
            try:
                leases=[{'mlsId':p['ListingId']} for p in rows if county(p) and allowed(p) and p.get('PropertyType')=='Residential Lease' and p.get('PropertySubType')=='Single Family Residence' and p.get('StandardStatus')=='Active']
                if len(leases)<=100:rows=supplement(rows,leases,private/'property-cache',os.environ.get('MLS_GRID_TOKEN'))
                updated=supplement(rows,report['candidates'],private/'property-cache',os.environ.get('MLS_GRID_TOKEN'))
                # Rebuild costs for selected homes; do not replace them with unsupplemented candidates.
                refreshed=make_report(profile,updated,run,evidence)
                by_id={c['mlsId']:c for c in refreshed['candidates']}
                if all(c['mlsId'] in by_id for c in report['candidates']):report=refreshed
                else:
                    # Selection may change with verified costs; supplement the second shortlist once.
                    updated=supplement(updated,refreshed['candidates'],private/'property-cache',os.environ.get('MLS_GRID_TOKEN'));report=make_report(profile,updated,run,evidence)
            except (requests.RequestException,ValueError,KeyError):
                report['status']='partial';report['limitations'].append('Live property-cost refresh unavailable; tax and HOA fallbacks are estimates.')
            save(private/(profile['leadId']+'.json'),report)
            if not args.no_publish:
                r=session.post(args.api+'/api/svc/investor-research',json=report,headers={'Authorization':'Bearer '+os.environ['INVESTOR_RESEARCH_TOKEN']},timeout=40,allow_redirects=False)
                if r.status_code==409:completed.append({'leadId':profile['leadId'],'state':'criteria_changed'});continue
                if not r.ok:raise RuntimeError('Report publication failed: HTTP '+str(r.status_code))
            completed.append({'leadId':profile['leadId'],'state':report['status'],'candidates':len(report['candidates'])})
        save(private/'latest-run.json',{'at':utc(),'state':'complete','reports':completed});print(json.dumps({'state':'complete','reports':completed}))
if __name__=='__main__':main()
