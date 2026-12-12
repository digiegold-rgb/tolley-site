"""Daily private directory. All provider requests go through worker.fetch."""
import fcntl,json,os,sqlite3,subprocess,sys,tempfile
from pathlib import Path
from datetime import datetime,timedelta,timezone
from zoneinfo import ZoneInfo
import worker

FIELDS={'Member': 'MemberKey MemberMlsId MemberFullName MemberFirstName MemberLastName MemberEmail MemberDirectPhone MemberOfficePhone MemberStateLicense MemberStatus OfficeKey OfficeMlsId ModificationTimestamp', 'Office':'OfficeKey OfficeMlsId OfficeName ModificationTimestamp'}

def apply(db,resource,rows,table='directory'):
    for row in rows:
        ident=row.get(resource+'Key') or row.get(resource+'MlsId')
        if not ident or row.get('OriginatingSystemName')!='hmls': raise RuntimeError('Invalid directory identity')
        if row.get('MlgCanView') is not True:
            db.execute('DELETE FROM directory WHERE resource=? AND id=?',(resource,ident))
            db.execute('DELETE FROM staging WHERE resource=? AND id=?',(resource,ident))
            continue
        clean={k:row.get(k) for k in FIELDS[resource].split()}
        prior=db.execute(f'SELECT payload FROM {table} WHERE resource=? AND id=?',(resource,ident)).fetchone()
        if prior and (json.loads(prior[0]).get('ModificationTimestamp') or '')>(clean.get('ModificationTimestamp') or ''): continue
        db.execute(f'INSERT OR REPLACE INTO {table} VALUES (?,?,?)',(resource,ident,json.dumps(clean)))

def snapshot(db):
    return {'checkedAt':worker.get(db,'directory_checked'),'members':[json.loads(p) for p, in db.execute("SELECT payload FROM directory WHERE resource='Member'")], 'offices':[json.loads(p) for p, in db.execute("SELECT payload FROM directory WHERE resource='Office'")]}

def publish(db,error=None):
    root=Path(os.environ.get('MLS_DIRECTORY_ROOT','/home/jelly/tolley-agent-directory'))
    command=['node','--env-file='+str(Path.home()/'.config/tolley-mls/publication.env'),'--import','tsx',str(root/'ops/spark/publish-agent-directory.ts')]
    if error:
        subprocess.run(command+['--error'],cwd=root,check=True,stdout=subprocess.DEVNULL)
    elif worker.get(db,'directory_checked'):
        with tempfile.NamedTemporaryFile(mode='w',dir=worker.STATE,suffix='.json') as f:
            json.dump(snapshot(db),f);f.flush()
            subprocess.run(command+[f.name],cwd=root,check=True)

def run(force=False):
    os.umask(0o077)
    with (worker.STATE/'directory.lock').open('a') as lock:
        try: fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        except BlockingIOError: return
        db=worker.connect(worker.STATE/'directory.sqlite3')
        for table in ('directory','staging'):
            db.execute(f'CREATE TABLE IF NOT EXISTS {table} (resource TEXT,id TEXT,payload TEXT,PRIMARY KEY(resource,id))')
        local=datetime.now(ZoneInfo('America/Chicago'))
        if not force and (local.hour<6 or worker.get(db,'directory_day')==local.date().isoformat()): return
        worker.ensure_api_enabled()
        usage=worker.connect(worker.STATE/'listings.sqlite3')
        cfg=worker.dotenv_values(Path.home()/'.config/tolley-mls/grid.env')
        session=worker.requests.Session()
        session.headers.update({'Authorization':'Bearer '+cfg['MLS_GRID_TOKEN'],'Accept-Encoding':'gzip','User-Agent':'TolleyIO-Spark/1.0'})
        try:
            for resource in ('Office','Member'):
                start=worker.now();checkpoint=worker.parse(worker.get(db,'directory_'+resource))
                full=not checkpoint or start-checkpoint>timedelta(days=6)
                extra=' and MlgCanView eq true' if full else ' and ModificationTimestamp gt '+worker.stamp(checkpoint-timedelta(minutes=5))
                url='https://api.mlsgrid.com/v2/'+resource+'?'+worker.urlencode({'$filter':"OriginatingSystemName eq 'hmls'"+extra,'$top':1000})
                with db:
                    db.execute('DELETE FROM staging WHERE resource=?',(resource,))
                    if not full: db.execute('INSERT INTO staging SELECT * FROM directory WHERE resource=?',(resource,))
                seen=set();pages=0
                while url:
                    if url in seen or pages>=100: raise RuntimeError('Directory page bound exceeded')
                    seen.add(url)
                    data=worker.fetch(usage,session,url,resource=resource)
                    with db: apply(db,resource,data['value'],'staging')
                    url=data.get('@odata.nextLink');pages+=1
                    print(json.dumps({'directoryResource':resource,'pages':pages}),flush=True)
                with db:
                    db.execute('DELETE FROM directory WHERE resource=?',(resource,))
                    db.execute('INSERT INTO directory SELECT * FROM staging WHERE resource=?',(resource,))
                    db.execute('DELETE FROM staging WHERE resource=?',(resource,))
                    worker.put(db,'directory_'+resource,worker.stamp(start))
            with db: worker.put(db,'directory_checked',worker.stamp(worker.now()))
            publish(db)
            with db: worker.put(db,'directory_day',local.date().isoformat())
            worker.save(worker.STATE/'directory-run.json',{'state':'complete','checkedAt':worker.get(db,'directory_checked')})
        except Exception as exc:
            # Publish already-known removals, even if a later provider page failed.
            try: publish(db);publish(db,error=True)
            except Exception: pass
            worker.save(worker.STATE/'directory-run.json',{'state':'error','error':type(exc).__name__,'at':worker.stamp(worker.now())})
            raise
        finally:
            session.close();usage.close();db.close()

if __name__=='__main__':
    try: run('--force' in sys.argv)
    except Exception as exc:
        print(json.dumps({'directory':'failed','error':type(exc).__name__}),flush=True)
        sys.exit(1)
