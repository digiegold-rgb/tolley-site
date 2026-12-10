#!/usr/bin/env python3
"""One inbound job per run; private shared vendor budget, no outbound capabilities."""
import json,os,sys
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
        matches=0
        for result in evidence.get('results',[]):
            for person in result.get('persons',[])[:3]:
                name=person.get('name','')
                if not name or name.casefold().split()[-1:]!=source['name'].casefold().split()[-1:]:
                    identity='conflict';unknowns.append('Provider returned a conflicting name; owner review required.');continue
                phones=[p.get('e164_format') for p in person.get('phone_numbers',[])]
                emails=[p.get('email_address','').lower() for p in person.get('emails',[])]
                anchored=(source.get('phone') in phones if source.get('phone') else False) or (source.get('email','').lower() in emails if source.get('email') else False)
                if identity!='conflict':identity='unconfirmed'
                def add(kind,value):
                    if value:facts.append({'type':kind,'value':value[:500],'sourceUrl':evidence['source'],'observedAt':evidence['checked_at'].replace('+00:00','Z'),'confidence':'unconfirmed'})
                add('name',name)
                if anchored:
                    matches+=1
                    if source.get('phone') in phones:add('phone',source['phone'])
                    if source.get('email','').lower() in emails:add('email',source['email'])
                else:unknowns.append('Same-name candidate lacks an exact phone or email match.')
        if matches>1:unknowns.append('Multiple candidates share an anchor. Do not assume a unique identity.')
        if not facts:unknowns.append('No confirmed person found. Ask the inquirer directly.')
    except (SherpaError,ValueError) as error:
        identity='unconfirmed'
        # Stable reason codes only; never expose a vendor response or credentials.
        reason=str(error) if isinstance(error,SherpaError) else 'invalid_evidence'
        if not __import__('re').fullmatch(r'[a-z0-9_]{1,90}',reason):reason='verification_failed'
        unknowns.append('Verification incomplete: '+reason+'. Inquiry still needs a response.')
    unknowns.extend(['Social and employment search are not connected; no employer or social profile claimed.','Selling or moving timeline must be confirmed.','No financial or ownership assumptions established.'])
    result=session.post(base+'/api/svc/leads/'+job['leadId']+'/enrichment',
        headers={'Idempotency-Key':job['id']},json={'facts':facts[:40],'unknowns':unknowns[:20],'identity':identity},timeout=30)
    result.raise_for_status()
    return {'state':'complete','facts':len(facts),'identity':identity}

if __name__=='__main__':
    try:print(json.dumps(run()))
    except Exception as error:print(json.dumps({'state':'failed','error':type(error).__name__}));raise SystemExit(1)
