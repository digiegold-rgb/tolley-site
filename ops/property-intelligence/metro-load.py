#!/usr/bin/env python3
"""Load a reconciled metro capture under the shared property worker lock.
Usage (with worker environment configured): metro-load.py CAPTURE_DIRECTORY [--finish]
This imports the internal source manifest; it does not grant display rights.
"""
import fcntl,hashlib,json,os,subprocess,sys
from pathlib import Path
OPS=Path(__file__).resolve().parent
ROOT=Path('/home/jelly/property-intelligence')
def main():
 os.umask(0o077);directory=Path(sys.argv[1]);receipt=json.loads((directory/'normalization-receipt.json').read_text())
 canonical=directory/'canonical.jsonl'
 with canonical.open('rb') as file:digest=hashlib.file_digest(file,'sha256').hexdigest()
 if digest!=receipt['canonicalSha256']:raise ValueError('Canonical checksum changed')
 manifest=json.loads((directory/'source.json').read_text())
 if manifest['id']!='metro-public-records-internal' or manifest['aggregateAllowed'] or manifest['detailsAllowed']:raise ValueError('Combined source is internal-only')
 node=['node','--env-file=/home/jelly/.config/property-intelligence/worker.env','--import','tsx',str(OPS/'cli.ts')]
 def run(args):subprocess.run(args,check=True)
 with (ROOT/'worker.lock').open('a') as lock:
  fcntl.flock(lock,fcntl.LOCK_EX)
  if '--finish' not in sys.argv[2:]:
   run(node+['source',str(directory/'source.json')])
   run(node+['work']) # Rebuild the existing public summary after registry invalidation.
   run(node+['import',manifest['id'],str(canonical)])
  run(node+['verify-import',manifest['id'],str(canonical)])
  run(node+['work'])
  marker=ROOT/'metro-baseline.json';tmp=marker.with_suffix('.tmp')
  tmp.write_text(json.dumps(dict(receipt,directory=str(directory))));tmp.replace(marker)
 print(json.dumps({'loaded':receipt['newParcels'],'observations':receipt['observations'],'publicDisplay':False}),flush=True)
if __name__=='__main__':main()
