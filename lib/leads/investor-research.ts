import {z} from 'zod';
import {prisma} from '@/lib/prisma';
import {investorMandate} from './investor-mandate';
import {assertNotSuppressed} from './intelligence-suppression';
import {PipelineError} from '@/lib/foreclosure/policy';
import {isFreshPropertyFeed} from '@/lib/property-public';
const text=z.string().max(1200),num=z.number().finite(),nullable=num.nullable();
const cost=z.object({monthlyDebtService:num,annualTaxUsed:num,annualHoaUsed:num,cashRequiredBeforeUnpricedRepairs:num,breakEvenMonthlyRent:nullable,noiAnnual:nullable,capRatePct:nullable,cashFlowMonthly:nullable,cashOnCashPct:nullable,allCashMonthlyAfterReserves:nullable});
export const assumptionsSchema=z.object({vacancyPct:num.min(0).max(40),managementPct:num.min(0).max(30),maintenancePct:num.min(0).max(30),capexPct:num.min(0).max(30),taxRatePct:num.min(0).max(10),insuranceAnnual:num.min(0).max(100000),downPaymentPct:num.min(0).max(100),interestRatePct:num.min(0).max(30),loanYears:num.int().min(1).max(40),closingCostPct:num.min(0).max(15),initialRepairs:num.min(0).max(1000000)}).strict();
export const investorReportSchema=z.object({
 schemaVersion:z.literal(1),leadId:z.string().max(100),briefId:z.string().max(200),criteriaHash:z.string().regex(/^[a-f0-9]{64}$/),generatedAt:z.iso.datetime(),replicaAt:z.iso.datetime(),status:z.enum(['ready','partial','stale','unavailable']),
 mandate:z.object({eligible:z.boolean(),mode:text,criteriaHash:text,strategy:text,propertyType:text,market:text,priceMin:nullable,priceMax:nullable,zips:z.array(text).max(30),cities:z.array(text).max(30),review:z.array(text).max(20),goals:z.array(text).max(20),sources:z.array(z.object({messageId:text,receivedAt:z.iso.datetime(),text:z.string().max(8000)})).max(100)}),
 assumptions:assumptionsSchema,
 scope:z.object({description:text,saleCount:num.int().nonnegative(),leaseCount:num.int().nonnegative(),priceBands:z.array(z.object({name:text,min:num,max:num})).max(3)}),
 sources:z.array(z.object({url:z.url().refine(u=>['www2.census.gov','www.fhfa.gov','data.bls.gov'].includes(new URL(u).hostname)),label:text,period:text,fetchedAt:z.iso.datetime(),sha256:z.string().length(64),lastModified:text.nullable(),bytes:num})).max(30),
 areas:z.array(z.object({zip:z.string().regex(/^\d{5}$/),county:text,cities:z.array(text).max(30),activeSaleCount:num,medianAsk:num,activeLeaseCount:num,
 acs:z.object({period:text,population:nullable,households:nullable,renterHouseholds:nullable,renterSharePct:nullable,rentalVacancyPct:nullable,vacantForRent:nullable,vacantForRentMoe:nullable,vacancyReliability:text,sfhRenterSharePct:nullable,medianGrossRent:nullable,medianGrossRentMoe:nullable,householdChangePct:nullable,householdChangeExceedsMoe:z.boolean().nullable(),changePeriods:text.nullable(),note:text}).nullable(),
 countyHouseholdChangePct:nullable,countyHouseholdChangeExceedsMoe:z.boolean().nullable(),jobs:z.object({employment:nullable,yearOverYearPct:nullable,period:text,note:text}).nullable(),hpi:z.object({year:num,oneYearPct:nullable,fiveYearPct:nullable,note:text}).nullable(),
 })).max(18),
 candidates:z.array(z.object({mlsId:z.string().regex(/^[A-Za-z0-9_-]{1,100}$/),address:text,city:text,state:z.enum(['MO','KS']),zip:z.string().regex(/^\d{5}$/),countyFips:text,price:num.positive(),beds:nullable,baths:nullable,sqft:nullable,yearBuilt:nullable,annualTax:nullable,annualHoa:nullable,modifiedAt:z.iso.datetime(),attribution:text,url:z.url().refine(u=>u.startsWith('https://www.tolley.io/housing/property/')),priceBand:z.enum(['lower','middle','upper']),
 rentEvidence:z.object({compCount:num.int().min(0).max(5),qualifiedCount:num.int().min(0).max(5),low:nullable,median:nullable,high:nullable,confidence:z.enum(['asking_rent_scenario','insufficient_comps']),basis:text,comparables:z.array(z.object({mlsId:text,address:text,city:text,zip:text,ask:num,beds:nullable,distanceMiles:nullable,modifiedAt:z.iso.datetime(),attribution:text})).max(5)}),
 underwriting:cost,stress:cost,selectionReasons:z.array(text).max(12),missing:z.array(text).max(15),
 })).max(18),limitations:z.array(text).max(30),
}).strict();
export type InvestorReport=z.infer<typeof investorReportSchema>;
export async function currentMandate(subscriberId:string,leadId:string){
 const lead=await prisma.lead.findFirst({where:{id:leadId,ownerSubscriberId:subscriberId},select:{id:true,ownerName:true,ownerPhone:true,ownerEmail:true}});
 if(!lead)throw new PipelineError('Lead not found',404);
 await assertNotSuppressed(prisma,subscriberId,lead.ownerPhone,lead.ownerEmail);
 const brief=await prisma.crmActivity.findFirst({where:{subscriberId,leadId,type:'intelligence_brief'},orderBy:[{createdAt:'desc'},{id:'desc'}]});
 const mandate=investorMandate((brief?.metadata as {brief:Parameters<typeof investorMandate>[0]}|null)?.brief||{});
 return {lead,briefId:brief?.id,mandate};
}
export async function readInvestorReport(subscriberId:string,leadId:string){
 const current=await currentMandate(subscriberId,leadId);
 const row=await prisma.crmActivity.findUnique({where:{id:'investor-research:'+subscriberId+':'+leadId}});
 const parsed=investorReportSchema.safeParse(row?.metadata);
 if(!parsed.success)return {...current,report:null,notice:'Investment research is waiting for the next scan.'};
 const report=parsed.data;
 if(!current.mandate.eligible||current.briefId!==report.briefId||current.mandate.criteriaHash!==report.criteriaHash)return {...current,report:null,notice:'Correspondence changed. Research needs a fresh scan or review of the stated constraints.'};
 const feed=await prisma.publicPropertyFeed.findUnique({where:{id:'heartland'}});
 const fresh=Date.now()-Date.parse(report.replicaAt)<1800000&&Date.now()-Date.parse(report.generatedAt)<1800000&&!!feed?.available&&isFreshPropertyFeed(feed.checkedAt);
 if(!fresh)return {...current,report:{...report,status:'stale' as const,candidates:[],areas:[]},notice:'MLS evidence needs a fresh sync. Property results are hidden until refreshed.'};
 const rows=await prisma.publicProperty.findMany({where:{mlsId:{in:report.candidates.map(c=>c.mlsId)}},select:{mlsId:true,status:true,price:true,sourceModifiedAt:true}});
 const valid=new Map(rows.map(r=>[r.mlsId,r]));
 const candidates=report.candidates.filter(c=>{const p=valid.get(c.mlsId);return p?.status==='Active'&&p.price===c.price&&new Date(p.sourceModifiedAt).getTime()<=Date.parse(c.modifiedAt);});
 return {...current,report:{...report,candidates},notice:candidates.length<report.candidates.length?'Changed or unavailable listings were removed pending a new screen.':null};
}
