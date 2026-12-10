#!/usr/bin/env python3
"""Private stdio lead intake/brief access. No outbound messaging capabilities."""
import json,sys
from pathlib import Path
from urllib.parse import urlencode,quote
import requests
BASE='https://www.tolley.io'
FIELDS={'name':{'type':'string'},'phone':{'type':'string'},'email':{'type':'string'},'role':{'enum':['buyer','seller','both','unknown']},'source':{'enum':['broker_referral','site_form','hq_inbound','manual']},'sourceRef':{'type':'string'},'inquiryAt':{'type':'string','description':'UTC ISO inquiry time'},'comments':{'type':'string'},'permissionEvidence':{'type':'string','description':'Original inbound event or real conversation authorizing research'}}
TOOLS=[
 {'name':'read_investor_market_research','description':'Read the private email-derived rental investment study: current MLS shortlist, housing and employment evidence, rent-comparable limitations and scenario underwriting. Requires a saved lead; does not contact anyone.','inputSchema':{'type':'object','properties':{'leadId':{'type':'string'}},'required':['leadId'],'additionalProperties':False},'annotations':{'readOnlyHint':True,'openWorldHint':False}},
 {'name':'find_real_estate_lead','description':'Find a private real estate inquiry using its exact phone and/or email. When both are supplied, both must match. No enrichment or message is sent.','inputSchema':{'type':'object','properties':{k:FIELDS[k] for k in ['phone','email']},'additionalProperties':False},'annotations':{'readOnlyHint':True,'openWorldHint':False}},
 {'name':'save_real_estate_inquiry','description':'Save an inbound or consented buyer/seller inquiry and queue a pre-call brief using the shared verification allowance. sourceRef is the stable retry key: retain it on retries. Never submit a cold list or invent permission evidence. This does not send messages.','inputSchema':{'type':'object','properties':FIELDS,'required':['name','role','source','sourceRef','inquiryAt','permissionEvidence'],'additionalProperties':False},'annotations':{'readOnlyHint':False,'destructiveHint':False,'idempotentHint':True,'openWorldHint':False}},
 {'name':'read_real_estate_brief','description':'Read the latest private pre-call brief. Preserve unknowns, provenance and owner-review status; do not treat vendor candidates as confirmed people.','inputSchema':{'type':'object','properties':{'leadId':{'type':'string'}},'required':['leadId'],'additionalProperties':False},'annotations':{'readOnlyHint':True,'openWorldHint':False}},
]
def invoke(name,args):
    config=(Path.home()/'.config/tolley-lead-intelligence/estates.env').read_text()
    token=next(line.split('=',1)[1] for line in config.splitlines() if line.startswith('LEAD_SERVICE_TOKEN='))
    session=requests.Session();session.trust_env=False
    session.headers.update({'Authorization':'Bearer '+token})
    if name=='find_real_estate_lead':r=session.get(BASE+'/api/svc/leads?'+urlencode(args),timeout=30,allow_redirects=False)
    elif name=='read_investor_market_research':r=session.get(BASE+'/api/svc/investor-research?'+urlencode({'leadId':args['leadId']}),timeout=30,allow_redirects=False)
    elif name=='read_real_estate_brief':r=session.get(BASE+'/api/svc/leads/'+quote(args['leadId'],safe='')+'/brief',timeout=30,allow_redirects=False)
    elif name=='save_real_estate_inquiry':r=session.post(BASE+'/api/svc/leads',json=args,headers={'Idempotency-Key':args['sourceRef']},timeout=30,allow_redirects=False)
    else:raise ValueError('Unknown tool')
    return {'content':[{'type':'text','text':json.dumps(r.json())}],'isError':not r.ok}
def handle(req):
    method=req.get('method');params=req.get('params') or {}
    if method=='initialize':return {'protocolVersion':'2024-11-05','capabilities':{'tools':{}},'serverInfo':{'name':'tolley-leads','version':'1.1.0'}}
    if method=='ping':return {}
    if method=='tools/list':return {'tools':TOOLS}
    if method=='tools/call':
        try:return invoke(params.get('name'),params.get('arguments') or {})
        except Exception:return {'content':[{'type':'text','text':'Lead service unavailable; no success recorded. Check the saved inquiry before retrying with the same sourceRef.'}],'isError':True}
    raise ValueError('Method not found')
if __name__=='__main__':
    for line in sys.stdin:
        try:
            req=json.loads(line)
            if 'id' not in req:continue
            try:out={'jsonrpc':'2.0','id':req['id'],'result':handle(req)}
            except Exception:out={'jsonrpc':'2.0','id':req['id'],'error':{'code':-32601,'message':'Method not found'}}
            print(json.dumps(out),flush=True)
        except ValueError:continue
