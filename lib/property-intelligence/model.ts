import {z} from 'zod';

export const COUNTIES = [
 ['20091','Johnson, KS'],['20103','Leavenworth, KS'],['20107','Linn, KS'],['20121','Miami, KS'],['20209','Wyandotte, KS'],
 ['29013','Bates, MO'],['29025','Caldwell, MO'],['29037','Cass, MO'],['29047','Clay, MO'],['29049','Clinton, MO'],['29095','Jackson, MO'],['29107','Lafayette, MO'],['29165','Platte, MO'],['29177','Ray, MO'],
] as const;
export const KINDS=['inventory','ownership','listing','loan','release','financing','tax','permit','probate','valuation','parcel_change'] as const;
const money=z.number().finite().min(0).max(1e12);
const date=z.iso.date();
const text=z.string().trim().min(1).max(300);
export const payloadSchema=z.discriminatedUnion('kind',[
 z.object({kind:z.literal('inventory'),address:text,units:z.number().int().min(0).max(100000).nullable(),residential:z.boolean().nullable(),newConstruction:z.boolean().nullable(),lat:z.number().min(-90).max(90).nullable(),lng:z.number().min(-180).max(180).nullable(),aliases:z.array(text).max(30).default([]),buildingCount:z.number().int().min(0).nullable().default(null)}).strict(),
 z.object({kind:z.literal('ownership'),owner:text,ownerType:z.enum(['individual','llc','trust','other','unknown']),transferType:z.enum(['purchase','transfer','snapshot']),price:money.nullable(),purchasedOn:date.nullable(),rentalVerified:z.boolean().nullable().default(null)}).strict(),
 z.object({kind:z.literal('listing'),listingId:text,status:z.enum(['active','coming_soon','pending','hold','off_market','sold','withdrawn','expired']),listedOn:date,checkedAt:z.iso.datetime(),episodeId:text}).strict(),
 z.object({kind:z.literal('loan'),loanId:text,principal:money,annualRate:z.number().min(0).max(100).nullable(),termMonths:z.number().int().min(1).max(600).nullable(),firstPayment:date.nullable(),purpose:z.enum(['purchase','refinance','other']),fixedRate:z.boolean(),replaces:z.array(text).max(20).default([])}).strict(),
 z.object({kind:z.literal('release'),loanId:text}).strict(),
 z.object({kind:z.literal('financing'),status:z.enum(['paid_off','open','unknown']),completeLienSearch:z.boolean(),checkedOn:date}).strict(),
 z.object({kind:z.literal('tax'),taxYear:z.number().int().min(1900).max(2200),amountDue:money,status:z.enum(['unpaid','paid','disputed','payment_plan']),dueOn:date,checkedOn:date}).strict(),
 z.object({kind:z.literal('permit'),permitId:text,work:text,status:z.enum(['issued','completed','cancelled'])}).strict(),
 z.object({kind:z.literal('probate'),status:z.enum(['unconfirmed','confirmed','closed']),corroboratingRecord:z.string().max(500).nullable()}).strict(),
 z.object({kind:z.literal('valuation'),low:money,high:money,asOf:date,method:text}).strict().refine(x=>x.high>=x.low),
 z.object({kind:z.literal('parcel_change'),successors:z.array(text).min(1).max(100),reason:z.enum(['split','merge','renumber'])}).strict(),
]);
export const observationSchema=z.object({
 recordId:text,county:z.string().refine(v=>COUNTIES.some(c=>c[0]===v),'Outside the configured counties'),parcel:text,
 effectiveAt:z.iso.datetime(),recordedAt:z.iso.datetime(),sourceUrl:z.url().max(1500).refine(v=>['https:','http:'].includes(new URL(v).protocol)&&!new URL(v).username&&!new URL(v).password),
 match:z.enum(['exact_parcel','review']),deleted:z.boolean().default(false),payload:payloadSchema,
}).strict();
export type Observation=z.infer<typeof observationSchema> & {sourceId?:string};
export type Payload=z.infer<typeof payloadSchema>;
export type Projection=ReturnType<typeof project>;
const monthDiff=(a:Date,b:Date)=>(a.getUTCFullYear()-b.getUTCFullYear())*12+a.getUTCMonth()-b.getUTCMonth()-(a.getUTCDate()<b.getUTCDate()?1:0);
export function balance(principal:number,annualRate:number,termMonths:number,paidMonths:number){
 if(![principal,annualRate,termMonths,paidMonths].every(Number.isFinite)||principal<0||annualRate<0||termMonths<1)throw Error('Invalid loan terms');
 const n=Math.max(0,Math.min(termMonths,Math.floor(paidMonths))),r=annualRate/1200;
 return Math.max(0,r===0?principal*(1-n/termMonths):principal*((1+r)**termMonths-(1+r)**n)/((1+r)**termMonths-1));
}
export function project(observations:Observation[],now=new Date(),marketCheck?:{checkedAt?:string;closedOn?:string}){
 // Corrections replace the same source record, including tombstones; late arrival does not rewrite chronology.
 const versions=new Map<string,Observation>();
 for(const o of observations){const k=(o.sourceId||'')+':'+o.recordId;const prior=versions.get(k);if(!prior||o.recordedAt>prior.recordedAt)versions.set(k,o);}
 const events=[...versions.values()].filter(o=>!o.deleted&&o.match==='exact_parcel'&&Date.parse(o.effectiveAt)<=now.getTime()).sort((a,b)=>a.effectiveAt.localeCompare(b.effectiveAt)||a.recordedAt.localeCompare(b.recordedAt)||(a.sourceId||'').localeCompare(b.sourceId||'')||a.recordId.localeCompare(b.recordId));
 const latest=<K extends Payload['kind']>(kind:K)=>events.filter(e=>e.payload.kind===kind).at(-1)?.payload as Extract<Payload,{kind:K}>|undefined;
 const inventory=latest('inventory'),owner=latest('ownership'),finance=latest('financing'),valuation=latest('valuation');
 const loans=new Map<string,Extract<Payload,{kind:'loan'}>>(),taxes=new Map<number,Extract<Payload,{kind:'tax'}>>(),listings=new Map<string,Extract<Payload,{kind:'listing'}>>();
 for(const e of events){const p=e.payload;if(p.kind==='loan'){for(const id of p.replaces)loans.delete(id);loans.set(p.loanId,p);}if(p.kind==='release')loans.delete(p.loanId);if(p.kind==='tax')taxes.set(p.taxYear,p);if(p.kind==='listing')listings.set(p.listingId,p);}
 const marketed=['active','coming_soon','pending','hold'];
 const active=!!marketCheck?.checkedAt||[...listings.values()].some(l=>marketed.includes(l.status));
 const checked=marketCheck?.checkedAt||[...listings.values()].map(l=>l.checkedAt).sort().at(-1)||null;
 const unpaid=[...taxes.values()].filter(t=>t.amountDue>0&&t.status!=='paid'&&Date.parse(t.dueOn)<now.getTime());
 const verifiedUnpaid=unpaid.filter(t=>t.status==='unpaid');
 const probate=latest('probate');
 const override=verifiedUnpaid.length>0||(probate?.status==='confirmed'&&!!probate.corroboratingRecord);
 const cutoff=new Date(now);const day=cutoff.getUTCDate();cutoff.setUTCDate(1);cutoff.setUTCMonth(cutoff.getUTCMonth()-24);cutoff.setUTCDate(Math.min(day,new Date(Date.UTC(cutoff.getUTCFullYear(),cutoff.getUTCMonth()+1,0)).getUTCDate()));
 // Non-sale deeds don't erase a prior purchase, but a verified estate transfer may override it.
 const purchase=events.filter(e=>e.payload.kind==='ownership'&&e.payload.transferType==='purchase').at(-1)?.payload as Extract<Payload,{kind:'ownership'}>|undefined;
 const saleDate=[marketCheck?.closedOn,purchase?.purchasedOn].filter((d):d is string=>!!d&&Date.parse(d)<=now.getTime()).sort().at(-1);
 const recentPurchase=!!saleDate&&Date.parse(saleDate)>=Date.parse(cutoff.toISOString().slice(0,10))&&Date.parse(saleDate)<=now.getTime();
 const financingFresh=!!finance&&Date.parse(finance.checkedOn)<=now.getTime()&&now.getTime()-Date.parse(finance.checkedOn)<90*86400000;
 const paidOff=financingFresh&&finance?.status==='paid_off'&&finance.completeLienSearch&&loans.size===0;
 const loanEstimates=[...loans.values()].map(l=>({...l,estimatedBalance:l.fixedRate&&l.annualRate!==null&&l.termMonths!==null&&l.firstPayment!==null?balance(l.principal,l.annualRate,l.termMonths,Math.max(0,monthDiff(now,new Date(l.firstPayment))+1)):null}));
 const debtComplete=paidOff||!!(financingFresh&&finance?.completeLienSearch&&finance.status==='open'&&loanEstimates.length&&loanEstimates.every(l=>l.estimatedBalance!==null));
 const debt=paidOff?0:debtComplete?loanEstimates.reduce((s,l)=>s+l.estimatedBalance!,0):null;
 const value=valuation&&Date.parse(valuation.asOf)<=now.getTime()&&now.getTime()-Date.parse(valuation.asOf)<180*86400000?valuation:null;
 const equity=debt===null||!value?null:{low:value.low-debt,high:value.high-debt};
 const initialLoans=events.filter(e=>e.payload.kind==='loan'&&e.payload.purpose==='purchase'&&purchase?.purchasedOn&&Math.abs(Date.parse(e.effectiveAt)-Date.parse(purchase.purchasedOn))<=7*86400000);
 const initialById=new Map(initialLoans.map(e=>[(e.payload as Extract<Payload,{kind:'loan'}>).loanId,e.payload as Extract<Payload,{kind:'loan'}>]));
 const contribution=purchase?.price!==null&&purchase?.price!==undefined&&initialById.size?purchase.price-[...initialById.values()].reduce((s,l)=>s+l.principal,0):null;
 const inventoryAsOf=events.filter(e=>e.payload.kind==='inventory').at(-1)?.effectiveAt||null;
 const inventoryStale=!!inventoryAsOf&&now.getTime()-Date.parse(inventoryAsOf)>365*86400000;
 const outOfScope=!inventory||inventory.residential===false||inventory.newConstruction===true||(inventory.units!==null&&(inventory.units<1||inventory.units>4))||!!latest('parcel_change');
 const scopeUnknown=!!inventory&&(inventory.residential===null||inventory.units===null||inventoryStale);
 const disposition=outOfScope?'outside_scope':active?'marketed':recentPurchase&&!override?'recent_purchase':paidOff&&!override?'paid_off':scopeUnknown?'needs_review':'research';
 return {retired:!!latest('parcel_change'),address:inventory?.address||null,inventoryAsOf,inventoryStale,inventory:inventory||null,owner:owner||null,listing:{active,checkedAt:checked},financing:paidOff?'paid_off':loans.size?'recorded_loans':'unknown',recentPurchase,override:!!override&&(recentPurchase||paidOff)&&disposition==='research',disposition,
 taxYears:verifiedUnpaid.length,taxPriority:Math.min(3,verifiedUnpaid.length),taxes:[...taxes.values()],unpaidTaxAmount:unpaid.reduce((s,t)=>s+t.amountDue,0),probate:probate||null,
 loans:loanEstimates,estimatedDebt:debt,equity,valuation:value||null,initialContribution:contribution!==null&&contribution>=0?contribution:null,
 permits:events.filter(e=>e.payload.kind==='permit').map(e=>e.payload),sources:[...new Set(events.map(e=>e.sourceId).filter((s):s is string=>!!s))],
 assumptions:['Loan balances assume scheduled payments, no extra payments, and no unrecorded modifications.','Tax delinquency does not establish missed mortgage payments.','Research priority is not seller intent or investment profitability.'],evaluatedAt:now.toISOString()};
}
export const scenarioSchema=z.object({purchase:money.nullable(),closing:money.nullable(),repairs:money.nullable(),holding:money.nullable(),resale:money.nullable(),selling:money.nullable(),rent:money.nullable(),monthlyOperating:money.nullable(),monthlyDebt:money.nullable(),cashInvested:money.nullable()}).strict();
export type Scenario=z.infer<typeof scenarioSchema>;
export function economics(s:Scenario){
 const flip=[s.purchase,s.closing,s.repairs,s.holding,s.resale,s.selling].every(v=>v!==null)?s.resale!-s.purchase!-s.closing!-s.repairs!-s.holding!-s.selling!:null;
 const cashFlow=[s.rent,s.monthlyOperating,s.monthlyDebt].every(v=>v!==null)?s.rent!-s.monthlyOperating!-s.monthlyDebt!:null;
 return {flipProfit:flip,monthlyCashFlow:cashFlow,cashOnCashPct:cashFlow!==null&&s.cashInvested!==null&&s.cashInvested>0?cashFlow*12/s.cashInvested*100:null};
}
