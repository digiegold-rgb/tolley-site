#!/usr/bin/env python3
"""Capture reviewed public sources; no database mutation or public publication.
Usage: metro-capture.py NEW_OR_RESUMABLE_DIRECTORY KCMO_CANONICAL_JSONL
Run normalization only after every source has a count-reconciled receipt.
"""
import importlib.util,json,os,subprocess,sys
from pathlib import Path
OPS=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('capture',OPS/'arcgis-capture.py')
capture=importlib.util.module_from_spec(spec);spec.loader.exec_module(capture)
def main():
 os.umask(0o077);root=Path(sys.argv[1]);root.mkdir(parents=True,exist_ok=True)
 configs=json.loads((OPS/'county-capture-sources.json').read_text())
 for config in configs:
  directory='jackson-assessor-stable' if config['id']=='jackson-assessor' else config['id']
  print(json.dumps(capture.capture(config,root/directory)),flush=True)
 boundary={'id':'marc-county-boundaries','url':'https://gis2.marc2.org/arcgis/rest/services/LandUseDevelopment/DevelopmentByDecade/MapServer/12','geometry':True,'fields':'OBJECTID,FIPS,Name,StateFIPS'}
 capture.capture(boundary,root/'boundaries')
 features=[]
 for page in sorted((root/'boundaries').glob('page-*.json')):features.extend(json.loads(page.read_text())['features'])
 (root/'marc-counties.json').write_text(json.dumps({'features':features}))
 if not (root/'normalization-receipt.json').exists():subprocess.run([sys.executable,str(OPS/'metro-normalize.py'),str(root),sys.argv[2]],check=True)
 if not (root/'source.json').exists():(root/'source.json').write_text((OPS/'metro-source.internal.json').read_text())
 print((root/'normalization-receipt.json').read_text(),flush=True)
if __name__=='__main__':main()
