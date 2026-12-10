#!/usr/bin/env python3
"""Keep an inquiry's qualification draft in the local matcher; never invent filters."""
import json,os,tempfile
from pathlib import Path
import requests

def merge_profiles(existing,profiles):
    buyers=existing['buyers'];by_id={b['id']:b for b in buyers}
    for row in profiles:
        ident='inbound-'+row['leadId'].lower()
        # An owner-edited matcher profile is never overwritten or reactivated.
        if ident in by_id:continue
        profile=row['brief'].get('profile',{})
        buyers.append({'id':ident,'name':row['name'],'active':False,
            'property_types':['Residential'],
            **({'property_subtypes':['Single Family Residence']} if profile.get('propertyType')=='Single-family' else {}),
            'contact_ref':'https://www.tolley.io/leads/'+row['leadId'],
            'notes':'Qualification draft; matching inactive until owner confirms budget and search boundaries. '+json.dumps(profile,ensure_ascii=False)})
    return {'buyers':buyers}

def main():
    session=requests.Session();session.trust_env=False
    r=session.get('https://www.tolley.io/api/svc/buyer-profiles',headers={'Authorization':'Bearer '+os.environ['LEAD_SERVICE_TOKEN']},timeout=30,allow_redirects=False);r.raise_for_status()
    target=Path.home()/'mls-grid/buyers/criteria.json'
    # Matcher's scheduled service runs this as ExecStartPre, before reading criteria.
    import fcntl
    with target.with_suffix('.sync.lock').open('a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX)
        original=target.read_text() if target.exists() else '{"buyers":[]}'
        updated=merge_profiles(json.loads(original),r.json()['profiles'])
        data=json.dumps(updated,indent=2)+'\n'
        if data!=original:
            fd,name=tempfile.mkstemp(prefix='.criteria-',dir=target.parent)
            with os.fdopen(fd,'w') as out:out.write(data)
            if target.exists() and target.read_text()!=original:raise RuntimeError('Criteria changed during sync; retry later')
            os.replace(name,target)
    print(json.dumps({'state':'complete','buyer_profiles':len(updated['buyers'])}))
if __name__=='__main__':main()
