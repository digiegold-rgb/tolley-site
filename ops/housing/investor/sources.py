"""Public aggregate housing/economic evidence. No protected-class variables or people search."""
import csv,hashlib,io,json,math,os,re,time
from pathlib import Path
from datetime import datetime,timezone
import requests

COUNTIES={'29013':'Bates, MO','29025':'Caldwell, MO','29037':'Cass, MO','29047':'Clay, MO','29049':'Clinton, MO','29095':'Jackson, MO','29107':'Lafayette, MO','29165':'Platte, MO','29177':'Ray, MO','20091':'Johnson, KS','20103':'Leavenworth, KS','20107':'Linn, KS','20121':'Miami, KS','20209':'Wyandotte, KS'}
COUNTY_KEYS={(name.rsplit(', ',1)[1],name.split(',')[0].lower()):fips for fips,name in COUNTIES.items()}
ACS_TABLES={'B01003':[1],'B25003':[1,3],'B25004':[2,3],'B25032':[13,14],'B25064':[1]}

def utc():return datetime.now(timezone.utc).isoformat().replace('+00:00','Z')
def number(v):
    try:
        n=float(v)
        return n if math.isfinite(n) and n>=0 else None
    except (ValueError,TypeError):return None

def save(path,data):
    path=Path(path);path.parent.mkdir(parents=True,exist_ok=True,mode=0o700)
    tmp=path.with_suffix(path.suffix+'.tmp');tmp.write_text(json.dumps(data,allow_nan=False)+'\n');tmp.chmod(0o600);tmp.replace(path)

def public_file(url,cache,max_bytes=250_000_000):
    """Monthly cache with actual source period retained separately from download time."""
    cache=Path(cache);cache.mkdir(parents=True,exist_ok=True,mode=0o700)
    key=hashlib.sha256(url.encode()).hexdigest();path=cache/key;receipt=cache/(key+'.json')
    if path.exists() and receipt.exists() and time.time()-path.stat().st_mtime<30*86400:
        return path,json.loads(receipt.read_text())
    r=requests.get(url,timeout=(10,90),stream=True);r.raise_for_status()
    tmp=cache/(key+'.part');h=hashlib.sha256();size=0
    with tmp.open('wb') as out:
        for block in r.iter_content(1024*1024):
            size+=len(block)
            if size>max_bytes:raise ValueError('Public source exceeds download limit')
            h.update(block);out.write(block)
    tmp.chmod(0o600);tmp.replace(path)
    meta={'url':url,'fetchedAt':utc(),'sha256':h.hexdigest(),'lastModified':r.headers.get('Last-Modified'),'bytes':size}
    save(receipt,meta);return path,meta

def geo_key(raw,zips):
    if raw.startswith('050') and raw[-5:] in COUNTIES:return 'county:'+raw[-5:]
    if raw.startswith('860') and raw[-5:] in zips:return 'zip:'+raw[-5:]
    return None

def read_acs(path,table,columns,zips):
    result={}
    with Path(path).open(encoding='utf-8-sig') as f:
        reader=csv.DictReader(f,delimiter='|')
        expected=['GEO_ID']+[f'{table}_{kind}{i:03}' for i in columns for kind in ('E','M')]
        if not set(expected)<=set(reader.fieldnames or []):raise ValueError('Unexpected ACS table header')
        for row in reader:
            key=geo_key(row['GEO_ID'],zips)
            if key:result[key]={f'{kind}{i:03}':number(row.get(f'{table}_{kind}{i:03}')) for i in columns for kind in ('E','M')}
    return result

def acs_context(current,previous=None):
    def v(table,i,kind='E'):return current.get(table,{}).get(f'{kind}{i:03}')
    occupied,renters,for_rent,rented=v('B25003',1),v('B25003',3),v('B25004',2),v('B25004',3)
    denominator=sum([renters,for_rent,rented]) if all(x is not None for x in [renters,for_rent,rented]) else None
    rate=100*for_rent/denominator if denominator and for_rent is not None else None
    margin=v('B25004',2,'M')
    prior=(previous or {}).get('E001');prior_moe=(previous or {}).get('M001');current_moe=v('B25003',1,'M')
    change=100*(occupied/prior-1) if occupied is not None and prior else None
    growth_signal=None
    if change is not None and current_moe is not None and prior_moe is not None:
        growth_signal=abs(occupied-prior)>math.sqrt(current_moe**2+prior_moe**2)
    sfh=v('B25032',14);renter_units=v('B25032',13)
    return {'period':'2020–2024 ACS 5-year','population':v('B01003',1),'households':occupied,'renterHouseholds':renters,
        'renterSharePct':100*renters/occupied if occupied and renters is not None else None,
        'rentalVacancyPct':rate,'vacantForRent':for_rent,'vacantForRentMoe':margin,
        'vacancyReliability':'imprecise' if rate is None or margin is None or margin>=for_rent*.5 or (denominator or 0)<100 else 'usable_with_moe',
        'sfhRenterSharePct':100*sfh/renter_units if renter_units and sfh is not None else None,
        'medianGrossRent':v('B25064',1),'medianGrossRentMoe':v('B25064',1,'M'),
        'householdChangePct':change,'householdChangeExceedsMoe':growth_signal,
        'changePeriods':'2015–2019 vs 2020–2024; county geography only' if change is not None else None,
        'note':'ACS gross rent includes utilities and all rental structures; it is area context, not a current single-family rent comp. Vacancy is a multiyear survey estimate, not a property forecast. ZCTA approximates a postal ZIP.'}

def collect_acs(zips,cache):
    by_geo={};sources=[]
    for table,columns in ACS_TABLES.items():
        url=f'https://www2.census.gov/programs-surveys/acs/summary_file/2024/table-based-SF/data/5YRData/acsdt5y2024-{table.lower()}.dat'
        path,meta=public_file(url,cache);sources.append({**meta,'label':'Census ACS '+table,'period':'2020–2024'})
        for key,values in read_acs(path,table,columns,zips).items():by_geo.setdefault(key,{})[table]=values
    url='https://www2.census.gov/programs-surveys/acs/summary_file/2019/prototype/5YRData/acsdt5y2019-b25003.dat'
    path,meta=public_file(url,cache);sources.append({**meta,'label':'Census ACS household baseline','period':'2015–2019'})
    baseline=read_acs(path,'B25003',[1],set())
    return {key:acs_context(tables,baseline.get(key)) for key,tables in by_geo.items()},sources

def collect_hpi(zips,cache):
    import openpyxl
    url='https://www.fhfa.gov/hpi/download/annual/hpi_at_zip5.xlsx'
    path,meta=public_file(url,cache,max_bytes=80_000_000);parsed=Path(cache)/('hpi-'+meta['sha256']+'.json')
    if parsed.exists():all_zips=json.loads(parsed.read_text())
    else:
        book=openpyxl.load_workbook(path.open("rb"),read_only=True,data_only=True);all_zips={}
        for row in book.active.iter_rows(values_only=True,max_col=4):
            if len(row)<4:continue
            zipcode=str(row[0] or '').zfill(5);year=number(row[1]);index=number(row[3])
            if re.fullmatch(r'\d{5}',zipcode) and year and 1970<=year<=datetime.now().year and index:
                all_zips.setdefault(zipcode,{})[str(int(year))]=index
        book.close();save(parsed,all_zips)
    selected={}
    for zipcode in zips:
        years=all_zips.get(zipcode,{})
        if not years:continue
        end=max(map(int,years));latest=years[str(end)]
        selected[zipcode]={'year':end,'oneYearPct':100*(latest/years[str(end-1)]-1) if str(end-1) in years else None,'fiveYearPct':100*(latest/years[str(end-5)]-1) if str(end-5) in years else None,
            'note':'FHFA developmental ZIP5 all-transactions index, nominal and not seasonally adjusted; includes refinance appraisals. Historical change is not a forecast.'}
    return selected,{**meta,'label':'FHFA ZIP5 historical house-price index','period':'Annual; year shown per ZIP'}

def collect_jobs(cache):
    # Public QCEW area files: total covered employment, all ownership, all industries.
    # Source vintage is pinned and visible; do not relabel it as current employment.
    selected={};sources=[]
    for fips,name in COUNTIES.items():
        url=f'https://data.bls.gov/cew/data/api/2026/2/area/{fips}.csv'
        path,meta=public_file(url,cache,max_bytes=10_000_000)
        with path.open() as f:
            rows=csv.DictReader(f)
            row=next((r for r in rows if r.get('area_fips')==fips and r.get('own_code')=='0' and r.get('industry_code')=='10' and not r.get('disclosure_code')),None)
        if row:
            growth=float(row['oty_month3_emplvl_pct_chg'])
            if not math.isfinite(growth):raise ValueError('Invalid employment change')
            selected[name]={'employment':number(row['month3_emplvl']),'yearOverYearPct':growth,'period':'June 2026, QCEW 2026 Q2','note':'County workplace jobs covered by unemployment insurance; not neighborhood tenant demand.'}
            sources.append({**meta,'label':'BLS QCEW '+name,'period':'2026 Q2'})
    if not selected:raise ValueError('No published county employment rows')
    return selected,sources

def collect(zips,cache):
    cache=Path(cache);result={'generatedAt':utc(),'acs':{},'hpi':{},'jobs':{},'sources':[],'errors':[]}
    for name,fn in [('acs',lambda:collect_acs(zips,cache)),('hpi',lambda:collect_hpi(zips,cache)),('jobs',lambda:collect_jobs(cache))]:
        try:
            data,meta=fn();result[name]=data;result['sources'].extend(meta if isinstance(meta,list) else [meta])
        except Exception as e:result['errors'].append(name+': '+type(e).__name__)
    return result
