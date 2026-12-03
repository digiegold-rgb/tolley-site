#!/usr/bin/env python3
"""Read a completed local replica and publish only through the TS allowlist."""
import fcntl
import json
import os
import sqlite3
import subprocess
import tempfile
from datetime import datetime, timezone
from pathlib import Path

STATE=Path('/home/jelly/mls-grid/state')
ROOT=Path(__file__).resolve().parents[2]
CONFIG=Path('/home/jelly/.config/tolley-mls/publication.env')

def run():
    os.umask(0o077)
    command=['node','--env-file='+str(CONFIG),'--import','tsx',str(ROOT/'ops/spark/publish-public-properties.ts')]
    with (STATE/'worker.lock').open('a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        db=sqlite3.connect('file:'+str(STATE/'listings.sqlite3')+'?mode=ro',uri=True)
        try:
            db.execute('BEGIN')
            meta={k:json.loads(v) for k,v in db.execute('select key,value from meta')}
            receipt=json.loads((STATE/'latest-run.json').read_text())
            checkpoint=datetime.fromisoformat(meta['checkpoint'].replace('Z','+00:00'))
            if not meta.get('bootstrap_complete') or meta.get('job') or receipt.get('state')!='complete' or (datetime.now(timezone.utc)-checkpoint).total_seconds()>1800:
                subprocess.run(command+['--invalidate'],cwd=ROOT,check=True)
                raise RuntimeError('Replica is incomplete or stale; public feed invalidated')
            payload={'schemaVersion':1,'sourceCheckedAt':meta['checkpoint'],'properties':[json.loads(row[0]) for row in db.execute('select payload from properties')]}
        finally:
            db.close()
        # The local intermediate stays private, is not committed, and is removed
        # after the publisher has applied its strict public allowlist.
        with tempfile.NamedTemporaryFile(mode='w',suffix='.json',dir=STATE) as f:
            json.dump(payload,f); f.flush()
            subprocess.run(command+[f.name],cwd=ROOT,check=True)

if __name__=='__main__':
    try: run()
    except Exception as exc:
        print(json.dumps({'publication':'failed','error':type(exc).__name__}),flush=True)
        raise SystemExit(1)
