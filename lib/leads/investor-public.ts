import type {InvestorReport} from './investor-research';
import {PublicPropertySchema,isFreshPropertyFeed,propertyView} from '@/lib/property-public';

export type PublicInvestorStudy=Omit<InvestorReport,'leadId'|'briefId'|'criteriaHash'|'mandate'|'candidates'> & {
 candidates:Omit<InvestorReport['candidates'][number],'underwriting'|'stress'>[];
 audience:'public';scenarioKey:string;priceMax:number|null;listingCheckedAt:string|null;
};

/** Explicit client projection. Never serialize the source report or correspondence. */
export function publicInvestorStudy(r:InvestorReport,feed:{available:boolean;checkedAt:Date}|null,rows:{payload:unknown}[],enabled:boolean,now=Date.now()):PublicInvestorStudy{
 const fresh=enabled&&!!feed?.available&&isFreshPropertyFeed(feed.checkedAt,now);
 const checkedAt=fresh?feed!.checkedAt.toISOString():null;
 const properties=new Map(rows.flatMap(row=>{const p=PublicPropertySchema.safeParse(row.payload);return p.success?[[p.data.mlsId,p.data] as const]:[];}));
 const a=r.assumptions;
 return {
  schemaVersion:1,audience:'public',scenarioKey:'billma-v1',priceMax:null,listingCheckedAt:checkedAt,
  generatedAt:r.generatedAt,replicaAt:r.replicaAt,status:fresh?'partial':'stale',
  assumptions:{vacancyPct:a.vacancyPct,managementPct:a.managementPct,maintenancePct:a.maintenancePct,capexPct:a.capexPct,taxRatePct:a.taxRatePct,insuranceAnnual:a.insuranceAnnual,downPaymentPct:a.downPaymentPct,interestRatePct:a.interestRatePct,loanYears:a.loanYears,closingCostPct:a.closingCostPct,initialRepairs:a.initialRepairs},
  scope:{description:'Kansas City metro single-family homes for long-term rental research',saleCount:r.scope.saleCount,leaseCount:r.scope.leaseCount,priceBands:r.scope.priceBands.map(b=>({name:b.name,min:b.min,max:b.max}))},
  sources:r.sources.map(s=>({url:s.url,label:s.label,period:s.period,fetchedAt:s.fetchedAt,sha256:s.sha256,lastModified:s.lastModified,bytes:s.bytes})),
  areas:r.areas.map(x=>({zip:x.zip,county:x.county,cities:x.cities,activeSaleCount:x.activeSaleCount,medianAsk:x.medianAsk,activeLeaseCount:x.activeLeaseCount,
   acs:x.acs?{period:x.acs.period,population:x.acs.population,households:x.acs.households,renterHouseholds:x.acs.renterHouseholds,renterSharePct:x.acs.renterSharePct,rentalVacancyPct:x.acs.rentalVacancyPct,vacantForRent:x.acs.vacantForRent,vacantForRentMoe:x.acs.vacantForRentMoe,vacancyReliability:x.acs.vacancyReliability,sfhRenterSharePct:x.acs.sfhRenterSharePct,medianGrossRent:x.acs.medianGrossRent,medianGrossRentMoe:x.acs.medianGrossRentMoe,householdChangePct:x.acs.householdChangePct,householdChangeExceedsMoe:x.acs.householdChangeExceedsMoe,changePeriods:x.acs.changePeriods,note:'ACS survey estimates describe approximate ZIP areas; margins of error can be substantial.'}:null,
   countyHouseholdChangePct:x.countyHouseholdChangePct,countyHouseholdChangeExceedsMoe:x.countyHouseholdChangeExceedsMoe,
   jobs:x.jobs?{employment:x.jobs.employment,yearOverYearPct:x.jobs.yearOverYearPct,period:x.jobs.period,note:'County employment describes a wider market than the ZIP area.'}:null,
   hpi:x.hpi?{year:x.hpi.year,oneYearPct:x.hpi.oneYearPct,fiveYearPct:x.hpi.fiveYearPct,note:'Historical price changes are not forecasts.'}:null})),
  candidates:fresh?r.candidates.flatMap(c=>{
   const p=properties.get(c.mlsId);
   // Recheck display permission, status, price and revision against the fresh public feed.
   if(!p||p.status!=='Active'||p.price!==c.price||Date.parse(p.sourceModifiedAt)>Date.parse(c.modifiedAt))return [];
   return [{mlsId:p.mlsId,address:p.address,city:p.city,state:p.state,zip:p.zip.slice(0,5),countyFips:c.countyFips,price:p.price,beds:p.beds,baths:p.baths,sqft:p.sqft,yearBuilt:c.yearBuilt,annualTax:c.annualTax,annualHoa:c.annualHoa,modifiedAt:p.sourceModifiedAt,attribution:propertyView(p,checkedAt!).attribution,url:propertyView(p,checkedAt!).url,priceBand:c.priceBand,
    // Rental records are not part of the public IDX allowlist. Do not publish private comps or infer rents from them.
    rentEvidence:{compCount:0,qualifiedCount:0,low:null,median:null,high:null,confidence:'insufficient_comps' as const,basis:'Enter a verified or hypothetical monthly rent. No verified public long-term lease comparables are available for this estimate.',comparables:[]},
    selectionReasons:['Active single-family home in the saved metro study','Compare the area evidence and your rent scenario before deciding'],
    missing:['Achievable long-term rent and lease terms','Insurance quote','Tax reassessment after purchase','Inspection, repairs and capital replacements','HOA fees and rental restrictions'],
   }];
  }):[],
  limitations:['This is exploratory research, not a valuation, financing approval or forecast.','Housing supply counts and price bands describe the dated study; public property cards require a current displayable listing.','Survey estimates, county employment and historical price changes do not guarantee tenant demand, low vacancy or appreciation.','Rent and unquoted costs are scenarios. Confirm taxes, insurance, condition and rental restrictions before relying on returns.','Initial repairs start at zero because inspection costs are unknown; this is not an estimate of zero repairs.'],
 };
}
