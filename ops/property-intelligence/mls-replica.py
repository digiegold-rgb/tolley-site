#!/usr/bin/env python3
"""Read-only MLS replica adapter. Never imports a network client or MLS credential.
Requires a verified parcel crosswalk export and the replica's actual successful as-of timestamp.
Unmatched/ambiguous addresses go to review; no match is fabricated.
"""
import argparse, csv, json, os, re, sqlite3
from pathlib import Path
COUNTIES = {('KS','Johnson'):'20091',('KS','Leavenworth'):'20103',('KS','Linn'):'20107',('KS','Miami'):'20121',('KS','Wyandotte'):'20209',('MO','Bates'):'29013',('MO','Caldwell'):'29025',('MO','Cass'):'29037',('MO','Clay'):'29047',('MO','Clinton'):'29049',('MO','Jackson'):'29095',('MO','Lafayette'):'29107',('MO','Platte'):'29165',('MO','Ray'):'29177'}
SYNONYMS = dict(street='st', avenue='ave', boulevard='blvd', road='rd', drive='dr', lane='ln', court='ct', place='pl', terrace='ter', north='n', south='s', east='e', west='w')
def key(address): return ' '.join(SYNONYMS.get(w,w) for w in re.sub('[^a-z0-9 ]',' ',address.lower()).split())
def main():
    p=argparse.ArgumentParser(description=__doc__)
    for name in ['replica','crosswalk','crosswalk-db','output','as-of','source-url']: p.add_argument('--'+name,required=True)
    args=p.parse_args();os.umask(0o077)
    if Path(args.replica).resolve()==Path(args.crosswalk_db).resolve(): raise ValueError('Crosswalk must be a separate file')
    if Path(args.crosswalk_db).exists(): raise ValueError('Use a new crosswalk database path')
    cross=sqlite3.connect(args.crosswalk_db);cross.execute('CREATE TABLE crosswalk(county TEXT,address TEXT,parcel TEXT, UNIQUE(county,address,parcel))');cross.execute('CREATE INDEX lookup ON crosswalk(county,address)')
    with open(args.crosswalk,newline='') as f:
        for row in csv.DictReader(f): cross.execute('INSERT OR IGNORE INTO crosswalk VALUES (?,?,?)',(row['county'],key(row['address']),row['parcel']))
    cross.commit()
    source=sqlite3.connect(Path(args.replica).resolve().as_uri()+'?mode=ro',uri=True)
    counts={'matched':0,'review':0,'outsideCoverage':0}
    statuses={'Active':'active','Coming Soon':'coming_soon','Pending':'pending','Active Under Contract':'pending','Hold':'hold','Closed':'sold','Expired':'expired','Withdrawn':'withdrawn','Canceled':'withdrawn'}
    with open(args.output,'x') as out:
        for ident,modified,payload in source.execute('SELECT id,modified,payload FROM properties ORDER BY id'):
            item=json.loads(payload);county=COUNTIES.get((item.get('StateOrProvince'),item.get('CountyOrParish','').removesuffix(' County')))
            if not county: counts['outsideCoverage']+=1;continue
            address=' '.join(str(item.get(k) or '') for k in ['StreetNumber','StreetDirPrefix','StreetName','StreetSuffix','StreetDirSuffix','UnitNumber']).strip()
            matches=cross.execute('SELECT DISTINCT parcel FROM crosswalk WHERE county=? AND address=? LIMIT 2',(county,key(address))).fetchall()
            exact=len(matches)==1;parcel=matches[0][0] if exact else 'unmatched-mls-'+ident
            listed=item.get('OnMarketDate') or item.get('ListingContractDate')
            status=statuses.get(item.get('StandardStatus'))
            if not listed or not status: counts['review']+=1;continue
            row={'recordId':ident,'county':county,'parcel':parcel,'effectiveAt':modified,'recordedAt':args.as_of,'sourceUrl':args.source_url,'match':'exact_parcel' if exact else 'review','deleted':False,'payload':{'kind':'listing','listingId':ident,'episodeId':ident,'status':status,'listedOn':listed[:10],'checkedAt':args.as_of}}
            out.write(json.dumps(row)+'\n');counts['matched' if exact else 'review']+=1
    cross.close();source.close();print(json.dumps(counts))
if __name__=='__main__': main()
