#!/usr/bin/env python3
"""One inbound job per run; private shared vendor budget, no outbound capabilities."""
import json,os,sys
from pathlib import Path
import requests
sys.path.insert(0,'/home/jelly/skip-sherpa')
from sherpa import Client, SherpaError

def run():
    token=os.environ['LEAD_SERVICE_TOKEN']
    session=requests.Session();session.trust_env=False
    session.headers.update({'Authorization':'Bearer '+token,'Accept':'application/json'})
    base='https://www.tolley.io'
    response=session.post(base+'/api/svc/lead-jobs',timeout=25);response.raise_for_status()
    job=response.json().get('job')
    if not job:return {'state':'idle'}
    source=job['input'];facts=[];unknowns=[];identity='no_match'
    lookup={k:source[k] for k in ['email'] if source.get(k)}
    if source.get('phone'):lookup['phone_number']=source['phone']
    parts=source['name'].split()
    if parts:lookup.update(first_name=parts[0],last_name=parts[-1])
    try:
        evidence=Client().lookup('person',lookup,'Verify an inbound real estate inquiry before owner callback',automatic=True)
        for result in evidence.get('results',[]):
            for person in result.get('persons',[]):
                name=person.get('name','')
                # Never let phone-dominant results silently replace the inquirer.
                if not name or name.casefold().split()[-1:]!=source['name'].casefold().split()[-1:]:
                    identity='conflict';unknowns.append('Provider returned a conflicting name; owner review required.');continue
                if identity!='conflict':identity='unconfirmed'
                facts.append({'type':'name','value':name,'sourceUrl':evidence['source'],'observedAt':evidence['checked_at'],'confidence':'unconfirmed'})
        if not facts:unknowns.append('No confirmed person found. Ask the inquirer directly.')
    except (SherpaError,ValueError):unknowns.append('Verification unavailable or budget reached; inquiry still needs a response.')
    unknowns.extend(['Selling or moving timeline must be confirmed.','No financial or ownership assumptions established.'])
    result=session.post(base+'/api/svc/leads/'+job['leadId']+'/enrichment',
        headers={'Idempotency-Key':job['id']},json={'facts':facts[:40],'unknowns':unknowns[:20],'identity':identity},timeout=30)
    result.raise_for_status()
    return {'state':'complete','facts':len(facts),'identity':identity}

if __name__=='__main__':
    try:print(json.dumps(run()))
    except Exception as error:print(json.dumps({'state':'failed','error':type(error).__name__}));raise SystemExit(1)
