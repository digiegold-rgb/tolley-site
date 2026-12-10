"""Bounded, source-backed investment screen of the existing read-only MLS replica."""
import hashlib,json,math,sqlite3,statistics
from pathlib import Path
from datetime import datetime,timezone
from sources import COUNTIES,COUNTY_KEYS,utc,number

DEFAULTS={'vacancyPct':8,'managementPct':8,'maintenancePct':5,'capexPct':5,'taxRatePct':1.5,'insuranceAnnual':3000,'downPaymentPct':25,'interestRatePct':7,'loanYears':30,'closingCostPct':3,'initialRepairs':0}

def underwriting(price,rent,taxes=None,hoa=None,assumptions=None):
    a={**DEFAULTS,**(assumptions or {})}
    annual_tax=taxes if taxes is not None else price*a['taxRatePct']/100
    annual_hoa=hoa if hoa is not None else 0
    principal=price*(1-a['downPaymentPct']/100);r=a['interestRatePct']/1200;n=a['loanYears']*12
    debt=principal/n if r==0 else principal*r/(1-(1+r)**-n)
    operating_factor=(1-a['vacancyPct']/100)*(1-a['managementPct']/100)-a['maintenancePct']/100
    after_reserve=operating_factor-a['capexPct']/100
    fixed=annual_tax+a['insuranceAnnual']+annual_hoa
    cash=price*a['downPaymentPct']/100+price*a['closingCostPct']/100+a['initialRepairs']
    result={'monthlyDebtService':round(debt,2),'annualTaxUsed':round(annual_tax,2),'annualHoaUsed':round(annual_hoa,2),'cashRequiredBeforeUnpricedRepairs':round(cash,2),
        'breakEvenMonthlyRent':round((fixed/12+debt)/after_reserve,2) if after_reserve>0 else None,
        'noiAnnual':None,'capRatePct':None,'cashFlowMonthly':None,'cashOnCashPct':None,'allCashMonthlyAfterReserves':None}
    if rent is not None:
        noi=12*rent*operating_factor-fixed
        flow=12*rent*after_reserve-fixed-12*debt
        result.update(noiAnnual=round(noi,2),capRatePct=round(noi/price*100,2),cashFlowMonthly=round(flow/12,2),cashOnCashPct=round(flow/cash*100,2) if cash else None,allCashMonthlyAfterReserves=round((flow+12*debt)/12,2))
    return result

def fresh(at,now,max_seconds=1800):
    try:return 0<=(now-datetime.fromisoformat(at.replace('Z','+00:00'))).total_seconds()<max_seconds
    except (TypeError,ValueError,AttributeError):return False

def allowed(p):
    return p.get('MlgCanView') is True and 'IDX' in (p.get('MlgCanUse') or []) and p.get('InternetEntireListingDisplayYN') is True and p.get('InternetAddressDisplayYN') is True

def county(p):return COUNTY_KEYS.get((p.get('StateOrProvince'),str(p.get('CountyOrParish','')).split(',')[0].lower()))
def sqfeet(p):return next((number(p.get(k)) for k in ['LivingArea','LivingAreaTotal','AboveGradeFinishedArea'] if number(p.get(k))),None)
def distance(a,b):
    try:
        lat1,lon1,lat2,lon2=map(math.radians,[a['Latitude'],a['Longitude'],b['Latitude'],b['Longitude']])
        if not all([a['Latitude'],a['Longitude'],b['Latitude'],b['Longitude']]):return None
        h=math.sin((lat2-lat1)/2)**2+math.cos(lat1)*math.cos(lat2)*math.sin((lon2-lon1)/2)**2
        return 3958.76*2*math.asin(math.sqrt(min(1,h)))
    except (KeyError,TypeError,ValueError):return None

def address(p):return ' '.join(str(p[k]).strip() for k in ['StreetNumber','StreetDirPrefix','StreetName','StreetSuffix','StreetDirSuffix','UnitNumber'] if p.get(k))
def attribution(p):return ' · '.join(str(p[k]) for k in ['ListOfficeName','ListAgentFullName','AttributionContact'] if p.get(k))

def rent_evidence(p,leases):
    matches=[];beds=number(p.get('BedroomsTotal'));size=sqfeet(p)
    for comp in leases:
        rent=number(comp.get('ListPrice'));cbeds=number(comp.get('BedroomsTotal'));csize=sqfeet(comp)
        if str(comp.get('Furnished','')).lower()=='furnished':continue
        if not rent or beds is None or cbeds is None or cbeds!=beds:continue
        miles=distance(p,comp);samezip=str(comp.get('PostalCode'))[:5]==str(p.get('PostalCode'))[:5]
        if not (samezip or (miles is not None and miles<=5)):continue
        if size and csize and not .7<=csize/size<=1.3:continue
        matches.append((0 if samezip else 1,miles if miles is not None else 999,comp))
    matches.sort(key=lambda x:(x[0],x[1]));matches=matches[:5]
    qualified=[c for _,_,c in matches if size and sqfeet(c) and str(c.get('Furnished','')).lower()=='unfurnished' and str(c.get('LeaseAmountFrequency','')).lower()=='monthly' and any(t in str(c.get('HMS_LeaseOptions','')).lower() for t in ['year','12 month'])]
    values=[float(c['ListPrice']) for c in qualified]
    supported=len(values)>=3
    return {'compCount':len(matches),'qualifiedCount':len(values),'low':min(values) if supported else None,'median':statistics.median(values) if supported else None,'high':max(values) if supported else None,
        'confidence':'asking_rent_scenario' if supported else 'insufficient_comps',
        'basis':'Active single-family lease asking prices; same bedrooms, same ZIP or within 5 miles, size within 30% when both available. Known furnished homes excluded. A rent estimate needs at least three size-matched, explicitly unfurnished monthly leases with long-term terms; other asks are reference leads only. Verify condition, concessions and executed rents.',
        'comparables':[{'mlsId':c['ListingId'],'address':address(c),'city':str(c.get('City','')),'zip':str(c.get('PostalCode',''))[:5],'ask':c['ListPrice'],'beds':number(c.get('BedroomsTotal')),'distanceMiles':round(miles,2) if miles!=999 else None,'modifiedAt':c['ModificationTimestamp'],'attribution':attribution(c)} for _,miles,c in matches]}

def select_diverse(candidates,per_band=6):
    result=[]
    for band in ['lower','middle','upper']:
        rows=[c for c in candidates if c['priceBand']==band]
        # With no supported rent, sample around the band median instead of rewarding cheap distressed homes.
        midpoint=statistics.median(c['price'] for c in rows) if rows else 1
        rows.sort(key=lambda c:(c['rentEvidence']['qualifiedCount']<3,-c.get('_areaSignals',0),-c['underwriting']['cashFlowMonthly'] if c['underwriting']['cashFlowMonthly'] is not None else abs(c['price']/midpoint-1),c['mlsId']))
        zip_counts={};state_counts={};mixed_states=len({c['state'] for c in rows})>1
        for row in rows:
            if mixed_states and state_counts.get(row['state'],0)>=4:continue
            if zip_counts.get(row['zip'],0)>=2:continue
            result.append(row);state_counts[row['state']]=state_counts.get(row['state'],0)+1;zip_counts[row['zip']]=zip_counts.get(row['zip'],0)+1
            if sum(c['priceBand']==band for c in result)>=per_band:break
    return result

def make_report(profile,rows,run,evidence,assumptions=None,now=None):
    now=now or datetime.now(timezone.utc);a={**DEFAULTS,**(assumptions or {})};mandate=profile['researchMandate']
    report={'schemaVersion':1,'leadId':profile['leadId'],'briefId':profile['briefId'],'criteriaHash':mandate['criteriaHash'],'generatedAt':now.isoformat().replace('+00:00','Z'),'replicaAt':run.get('finishedAt') or run.get('startedAt'),
        'status':'ready','mandate':mandate,'assumptions':a,'scope':{'description':'Kansas City metropolitan counties in MO and KS; exploratory scope, not client-selected neighborhoods','saleCount':0,'leaseCount':0,'priceBands':[]},'sources':evidence.get('sources',[]),'areas':[],'candidates':[],
        'limitations':['A preliminary investment screen, not a recommendation to purchase. Listings priced below $10,000 are excluded as unpriced/auction or unusual-price records; investigate them separately.','Loan, vacancy, tax fallback, insurance, reserves and closing costs are editable scenarios, not client instructions or lender/insurer quotes.','Initial repair cost defaults to zero because inspections are missing; cash required excludes unpriced repairs.','HOA defaults to zero only for the scenario when unknown; verify restrictions and fees.','No protected-class demographics are collected or used to select homes.','Selection: within each price band, rent-comparable coverage first; then evidence of lower surveyed vacancy, county household growth beyond margin of error, and positive county job growth; then modeled cash flow when rent is supported, otherwise proximity to the price-band median. Maximum two homes per ZIP per band and four per state when both states are available. These are research priorities, not predicted returns.','Stress scenario uses low comparable ask, vacancy +4 points, insurance +25%, maintenance +3 points, interest +1 point. Historical appreciation is excluded from returns.']+evidence.get('errors',[])}
    if run.get('state')!='complete' or not fresh(report['replicaAt'],now):report['status']='stale';return report
    base=[p for p in rows if allowed(p) and county(p) and p.get('PropertySubType')=='Single Family Residence']
    leases=[p for p in base if p.get('PropertyType')=='Residential Lease' and p.get('StandardStatus')=='Active']
    sales=[p for p in base if p.get('PropertyType')=='Residential' and p.get('StandardStatus')=='Active' and (number(p.get('ListPrice')) or 0)>=10000 and address(p) and p.get('ListOfficeName')]
    if mandate.get('priceMin') is not None:sales=[p for p in sales if p['ListPrice']>=mandate['priceMin']]
    if mandate.get('priceMax') is not None:sales=[p for p in sales if p['ListPrice']<=mandate['priceMax']]
    if mandate.get('zips'):sales=[p for p in sales if str(p.get('PostalCode'))[:5] in mandate['zips']]
    if mandate.get('cities'):sales=[p for p in sales if str(p.get('City','')).casefold() in {c.casefold() for c in mandate['cities']}]
    prices=sorted(p['ListPrice'] for p in sales)
    report['scope'].update(saleCount=len(sales),leaseCount=len(leases))
    if not prices:report['status']='partial';report['limitations'].append('No current listings satisfy the stated filters.');return report
    lower,upper=prices[len(prices)//3],prices[2*len(prices)//3]
    report['scope']['priceBands']=[{'name':'lower','min':prices[0],'max':lower},{'name':'middle','min':lower,'max':upper},{'name':'upper','min':upper,'max':prices[-1]}]
    candidates=[]
    for p in sales:
        price=p['ListPrice'];rent=rent_evidence(p,leases);tax=number(p.get('TaxAnnualAmount'));hoa=None
        if tax is None:tax=number(str(p.get('HMS_TaxTotalAmount','')).replace(',',''))
        tax_note=None;year_built=number(p.get('YearBuilt'))
        if tax is not None and (tax/price<.005 or (year_built is not None and year_built>=now.year-1)):
            tax_note=f'Listing reports annual tax ${tax:,.0f}; low tax or recent construction needs post-sale/completion reassessment. Model uses the tax-rate assumption.'
            tax=None
        if p.get('AssociationFee')==0:hoa=0
        elif number(p.get('AssociationFee')) is not None:
            frequency=str(p.get('AssociationFeeFrequency','')).lower();multipliers={'monthly':12,'annually':1,'annual':1,'quarterly':4,'semi-annually':2}
            if frequency in multipliers:hoa=p['AssociationFee']*multipliers[frequency]
        cost=underwriting(price,rent['median'],tax,hoa,a)
        zipcode=str(p.get('PostalCode',''))[:5];fips=county(p)
        area=evidence.get('acs',{}).get('zip:'+zipcode,{})
        regional=evidence.get('acs',{}).get('county:'+fips,{})
        jobs=evidence.get('jobs',{}).get(COUNTIES[fips],{})
        reasons=[tax_note] if tax_note else [];signals=0
        if area.get('vacancyReliability')=='usable_with_moe' and area.get('rentalVacancyPct') is not None:
            reasons.append(f"Area rental vacancy estimate {area['rentalVacancyPct']:.1f}% (ACS 2020–24; survey uncertainty applies)")
            if area['rentalVacancyPct']<a['vacancyPct']:signals+=1
        if regional.get('householdChangeExceedsMoe') and (regional.get('householdChangePct') or 0)>0:
            signals+=1;reasons.append(f"County households increased {regional['householdChangePct']:.1f}% between ACS periods; exceeds combined margin of error")
        if (jobs.get('yearOverYearPct') or 0)>0:
            signals+=1;reasons.append(f"County covered employment grew {jobs['yearOverYearPct']:.1f}% year over year ({jobs['period']})")
        stress=underwriting(price,rent['low'],tax,hoa,{**a,'vacancyPct':min(40,a['vacancyPct']+4),'insuranceAnnual':a['insuranceAnnual']*1.25,'maintenancePct':min(30,a['maintenancePct']+3),'interestRatePct':min(30,a['interestRatePct']+1)})
        candidates.append({'mlsId':p['ListingId'],'address':address(p),'city':p.get('City',''),'state':p['StateOrProvince'],'zip':str(p.get('PostalCode',''))[:5],'countyFips':county(p),'price':price,'beds':number(p.get('BedroomsTotal')),'baths':number(p.get('BathroomsTotalInteger')),'sqft':sqfeet(p),'yearBuilt':number(p.get('YearBuilt')),'annualTax':tax,'annualHoa':hoa,'modifiedAt':p['ModificationTimestamp'],'attribution':attribution(p),'url':'https://www.tolley.io/housing/property/'+p['ListingId'],
            'priceBand':'lower' if price<lower else 'middle' if price<upper else 'upper','rentEvidence':rent,'underwriting':cost,'stress':stress,'_areaSignals':signals,
            'selectionReasons':['Active single-family listing in the KC research scope',str(rent['compCount'])+' nearby same-bedroom lease asks','Compared within its market price band']+reasons,
            'missing':['Insurance quote','Roof, HVAC, foundation and inspection','Rental licensing and HOA rental restrictions']+(['Current property tax'] if tax is None else [])+(['HOA fees'] if hoa is None else [])+(['At least three size-matched, unfurnished monthly long-term rent comparables'] if rent['qualifiedCount']<3 else ['Executed rents and monthly lease basis'])})
    report['candidates']=select_diverse(candidates)
    for c in report['candidates']:c.pop('_areaSignals',None)
    for zipcode in sorted({c['zip'] for c in report['candidates']}):
        selected=[p for p in sales if str(p.get('PostalCode'))[:5]==zipcode];fips=county(selected[0]);county_context=evidence.get('acs',{}).get('county:'+fips,{})
        report['areas'].append({'zip':zipcode,'county':COUNTIES[fips],'cities':sorted({str(p.get('City','')) for p in selected}),'activeSaleCount':len(selected),'medianAsk':statistics.median(p['ListPrice'] for p in selected),'activeLeaseCount':sum(str(p.get('PostalCode'))[:5]==zipcode for p in leases),
            'acs':evidence.get('acs',{}).get('zip:'+zipcode),'countyHouseholdChangePct':county_context.get('householdChangePct'),'countyHouseholdChangeExceedsMoe':county_context.get('householdChangeExceedsMoe'),'jobs':evidence.get('jobs',{}).get(COUNTIES[fips]),'hpi':evidence.get('hpi',{}).get(zipcode)})
    if evidence.get('errors') or any(c['rentEvidence']['qualifiedCount']<3 for c in report['candidates']):report['status']='partial'
    return report

def replica(base):
    base=Path(base);run=json.loads((base/'state/latest-run.json').read_text())
    with sqlite3.connect('file:'+str(base/'state/listings.sqlite3')+'?mode=ro',uri=True) as db:rows=[json.loads(r[0]) for r in db.execute('SELECT payload FROM properties')]
    return rows,run
