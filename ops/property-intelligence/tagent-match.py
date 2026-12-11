#!/usr/bin/env python3
"""Scoped matching client. Never fetches MLS provider data or sends outreach."""
import argparse,json,os,sys,time,urllib.request
from pathlib import Path
from datetime import datetime,timezone

def main():
 p=argparse.ArgumentParser();p.add_argument('--dry-run',action='store_true');a=p.parse_args()
 base=os.environ['TAGENT_RESEARCH_URL'].rstrip('/');key=os.environ['TAGENT_RESEARCH_KEY'];outcomes=[]
 for action in ['reconcile','links','refresh']:
  cursor='';seen=set()
  for page in range(1000):
   req=urllib.request.Request(base+'/api/svc/property-intelligence',data=json.dumps(dict(action=action,cursor=cursor,dryRun=a.dry_run)).encode(),headers={'Authorization':'Bearer '+key,'Content-Type':'application/json'},method='POST')
   with urllib.request.urlopen(req,timeout=90) as response:result=json.load(response)
   outcomes.append(dict(action=action,count=len(result['results']),states={s:sum(r['state']==s for r in result['results']) for s in set(r['state'] for r in result['results'])}))
   if any(r['state']=='stale' for r in result['results']):raise RuntimeError('A saved search failed; last good matches retained')
   cursor=result.get('nextCursor')
   if not cursor:break
   if cursor in seen:raise RuntimeError('Repeated matching cursor')
   seen.add(cursor);time.sleep(1.1)
  else:raise RuntimeError('Matching page bound exceeded')
 status=dict(checkedAt=datetime.now(timezone.utc).isoformat(),dryRun=a.dry_run,outcomes=outcomes)
 target=Path(os.environ.get('TAGENT_RESEARCH_STATUS','/home/jelly/property-intelligence/tagent-match-status.json'));tmp=target.with_suffix('.tmp');tmp.write_text(json.dumps(status));tmp.replace(target)
 print(json.dumps(status))
if __name__=='__main__':main()
