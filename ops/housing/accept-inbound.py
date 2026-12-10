#!/usr/bin/env python3
"""Read-only acceptance check against a private repair fixture. No outreach or lookup."""
import argparse,json,os
from pathlib import Path
from urllib.parse import quote
import requests
def main():
    parser=argparse.ArgumentParser();parser.add_argument('--input',required=True);parser.add_argument('--investor',action='store_true');args=parser.parse_args()
    fixture=json.loads(Path(args.input).read_text());expected=fixture['repair'];source=expected['input']
    session=requests.Session();session.trust_env=False;session.headers['Authorization']='Bearer '+os.environ['LEAD_SERVICE_TOKEN']
    r=session.get('https://www.tolley.io/api/svc/leads',params={k:source[k] for k in ('email','phone') if source.get(k)},timeout=30);r.raise_for_status();lead=r.json()['lead'];assert lead['id']==expected['leadId']
    r=session.get('https://www.tolley.io/api/svc/leads/'+quote(lead['id'],safe='')+'/brief',timeout=30);r.raise_for_status();brief=r.json()['brief']['metadata']['brief']
    assert brief['role']==source['role'];assert brief['inquiryAt']==source['inquiryAt'];assert brief['identity']==expected['evidence']['identity'];assert brief['version']>1
    if fixture.get('reply'):assert any(s['messageId']==fixture['reply']['messageId'] for s in brief['statements'])
    if args.investor:
        assert brief['profile']['buyerType']=='investor';assert brief['profile']['strategy']=='Long-term rental';assert brief['profile']['propertyType']=='Single-family'
        assert any('DSCR' in q for q in brief['questions'])
        assert brief['profile']['budget'] is None and brief['profile']['financing'] is None
    print(json.dumps({'state':'passed','leadId':lead['id'],'version':brief['version'],'role':brief['role'],'identity':brief['identity'],'buyerType':brief['profile']['buyerType'],'outreach':False,'provider_lookups':0}))
if __name__=='__main__':main()
