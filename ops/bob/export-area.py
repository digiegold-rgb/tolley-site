#!/usr/bin/env python3
"""Project only public ACS aggregates, never a client report or MLS data."""
import argparse,json,sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'housing/investor'))
from sources import COUNTIES
p=argparse.ArgumentParser();p.add_argument('evidence');p.add_argument('output');a=p.parse_args()
x=json.loads(Path(a.evidence).read_text())
keys=['period','households','renterSharePct','medianGrossRent','medianGrossRentMoe','rentalVacancyPct','vacancyReliability','note']
areas=[{'key':key,'label':COUNTIES.get(key.removeprefix('county:'),'ZIP '+key.removeprefix('zip:')),**{k:value.get(k) for k in keys}} for key,value in x['acs'].items()]
sources=[{k:s[k] for k in ['url','label','period','fetchedAt','sha256']} for s in x['sources'] if 'www2.census.gov' in s['url'] and s['period']=='2020–2024']
Path(a.output).write_text(json.dumps({'retrievedAt':x['generatedAt'],'areas':areas,'sources':sources},separators=(',',':'))+'\n')
