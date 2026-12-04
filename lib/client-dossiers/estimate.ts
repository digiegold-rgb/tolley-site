import {z} from 'zod';
import pmms from './pmms-monthly.json';
export const ESTIMATOR_VERSION='client-scenarios-1';
const money=z.number().finite().min(0).max(100_000_000);
const optionalMoney=money.nullable();
const date=z.iso.date();
export const dossierInput=z.object({
 name:z.string().trim().min(1).max(150),address:z.string().trim().min(5).max(300),
 analysisRequested:z.literal(true),requestEvidence:z.string().trim().min(10).max(1500),requestDate:date,
 inquiryId:z.string().max(128).nullable(),asOf:date,
 valueLow:money.positive(),valueMid:money.positive(),valueHigh:money.positive(),
 valueSource:z.string().trim().min(5).max(1000),valueDate:date,valueConfidence:z.enum(['low','medium','high']),
 loanMode:z.enum(['unknown','current_balance','original_loan','purchase_scenario']),
 principal:optionalMoney,purchasePrice:optionalMoney,loanDate:date.nullable(),loanSource:z.string().trim().max(1000),
 loanChanges:z.enum(['unknown','none_reported','later_loan']),
 rateMode:z.enum(['provided','pmms']),rate:z.number().finite().min(0).max(30).nullable(),
 termMonths:z.number().int().min(1).max(600),otherLiens:optionalMoney,
 sellingCostPercent:z.number().finite().min(0).max(50).nullable(),sellingCostsSource:z.string().trim().max(1000),
 ownerAsk:optionalMoney,timeline:z.string().trim().max(500),notes:z.string().trim().max(2000),
 draft:z.string().trim().min(1).max(2500).nullable(),
}).strict().superRefine((v,c)=>{
 const issue=(path:string,message:string)=>c.addIssue({code:'custom',path:[path],message});
 if(v.valueLow>v.valueMid||v.valueMid>v.valueHigh)issue('valueLow','Value range must be low ≤ middle ≤ high');
 for(const field of ['requestDate','valueDate','loanDate'] as const)if(v[field]&&v[field]>v.asOf)issue(field,'Evidence date cannot be after the analysis date');
 if(v.loanMode!=='unknown' && (!v.loanDate||v.loanSource.length<5))issue('loanSource','Loan date and source are required for loan analysis');
 if(['current_balance','original_loan'].includes(v.loanMode)&&v.principal===null)issue('principal','Enter the supplied principal, including zero if verified');
 if(v.loanMode==='purchase_scenario' && (v.purchasePrice===null||v.purchasePrice<=0))issue('purchasePrice','A positive supplied purchase price is required; no automatic back-cast');
 if(['original_loan','purchase_scenario'].includes(v.loanMode)&&(v.loanMode==='purchase_scenario'||v.principal!==0)&&v.rateMode==='provided'&&v.rate===null)issue('rate','Enter an explicit rate assumption');
 if(['original_loan','purchase_scenario'].includes(v.loanMode)&&(v.loanMode==='purchase_scenario'||v.principal!==0)&&v.rateMode==='pmms'&&v.termMonths!==360)issue('rateMode','The PMMS proxy is for 30-year loans. Supply an explicit rate for another term.');
 if(v.sellingCostPercent!==null&&v.sellingCostsSource.length<5)issue('sellingCostsSource','Record the source of the selling-cost assumption');
});
export type DossierInput=z.infer<typeof dossierInput>;
export type Band={low:number;mid:number;high:number};
export function remainingBalance(principal:number,rate:number,payments:number,term:number){
 if(![principal,rate,payments,term].every(Number.isFinite)||principal<0||rate<0||!Number.isInteger(payments)||payments<0||!Number.isInteger(term)||term<1||term>600||rate>30)throw Error('Invalid amortization inputs');
 const m=Math.min(payments,term),i=rate/1200;
 if(!principal||m===term)return 0;
 if(i===0)return principal*(1-m/term);
 return Math.max(0,principal*(-Math.expm1(-(term-m)*Math.log1p(i)))/(-Math.expm1(-term*Math.log1p(i))));
}
export function estimateDossier(raw:unknown,now=new Date()) {
 const v=dossierInput.parse(raw),today=now.toISOString().slice(0,10);
 if(v.asOf>today)throw Error('Analysis date cannot be in the future');
 const warnings:string[]=[],missing:string[]=[],assumptions:string[]=[];
 const limiting:string[]=[];
 let confidence=v.valueConfidence;
 const lower=(reason:string)=>{confidence='low';limiting.push(reason);};
 if((Date.parse(v.asOf)-Date.parse(v.valueDate))/86400000>30){warnings.push('Value evidence is more than 30 days old.');lower('Stale value evidence');}
 let balance:Band|null=null,rates:Band|null=null,payments:number|null=null,rateEvidence:Record<string,unknown>|null=null;
 if(v.loanMode==='unknown')missing.push('Ask the client for current principal or loan details they wish to share.');
 else if(v.loanMode==='current_balance') {
  balance={low:v.principal!,mid:v.principal!,high:v.principal!};
  assumptions.push('Client-supplied principal as of the evidence date; not a lender payoff.');
  if(v.loanDate!==v.asOf){warnings.push('Supplied principal has a different as-of date; it is not rolled forward.');lower('Dated principal balance');}
 } else if(v.loanChanges!=='none_reported') {
  missing.push(v.loanChanges==='later_loan'?'Obtain the replacement loan and any additional lien details before estimating balances.':'Confirm whether refinancing, extra borrowing or other loan changes occurred.');
  warnings.push('Original-loan calculation withheld until subsequent loan changes are resolved.');
  lower('Unresolved loan changes');
 } else if(v.loanMode==='original_loan'&&v.principal===0) {
  balance={low:0,mid:0,high:0};assumptions.push('Explicit zero original principal with no subsequent loan changes reported; other liens are considered separately.');
 } else {
  const [year,month]=v.loanDate!.split('-').map(Number),[ay,am]=v.asOf.split('-').map(Number);
  payments=Math.max(0,(ay-year)*12+am-month-1);
  assumptions.push('Fixed rate, scheduled payments, no extra principal or missed payments; first-payment timing approximated by elapsed calendar months minus one.');
  const historical=(pmms.months as Record<string,{low:number;mid:number;high:number;readings:number;through:string}>)[v.loanDate!.slice(0,7)];
  if(v.rateMode==='pmms') {
   if(!historical||historical.through>v.asOf)missing.push('No PMMS monthly snapshot available by this analysis date; supply an explicit rate assumption.');
   else {
    rates={low:Math.max(0,historical.low-0.5),mid:historical.mid,high:historical.high+0.5};
    rateEvidence={source:pmms.source,retrievedAt:pmms.retrievedAt,sha256:pmms.sha256,month:v.loanDate!.slice(0,7),readings:historical.readings,through:historical.through};
    assumptions.push('PMMS 30-year monthly average with an illustrative ±0.5 percentage-point spread around the observed min/max; not the client’s actual rate or a statistical confidence interval.');
    lower('Market-rate assumption');
   }
  }else {rates={low:v.rate!,mid:v.rate!,high:v.rate!};assumptions.push('Explicit rate supplied with the recorded loan evidence.');}
  if(rates) {
   const loans=v.loanMode==='purchase_scenario'?{low:v.purchasePrice!*0.8,mid:v.purchasePrice!*0.9,high:v.purchasePrice!*0.965}:{low:v.principal!,mid:v.principal!,high:v.principal!};
   balance={low:remainingBalance(loans.low,rates.low,payments,v.termMonths),mid:remainingBalance(loans.mid,rates.mid,payments,v.termMonths),high:remainingBalance(loans.high,rates.high,payments,v.termMonths)};
   if(v.loanMode==='purchase_scenario'){lower('Assumed original borrowing');assumptions.push('Illustrative borrowing scenarios: 80%, 90% and 96.5% of supplied purchase price. No actual loan amount is inferred.');}
   else if(confidence==='high'){confidence='medium';limiting.push('Scheduled-payment model rather than current principal evidence');}
  }
 }
 if(v.otherLiens===null)missing.push('Confirm other liens; enter zero only when explicitly confirmed.');
 if(v.sellingCostPercent===null)missing.push('Enter a selling-cost assumption from the reviewed cost sheet for a break-even scenario.');
 const equity=balance&&v.otherLiens!==null?{low:v.valueLow-balance.high-v.otherLiens,mid:v.valueMid-balance.mid-v.otherLiens,high:v.valueHigh-balance.low-v.otherLiens}:null;
 const breakEven=balance&&v.otherLiens!==null&&v.sellingCostPercent!==null?{low:(balance.low+v.otherLiens)/(1-v.sellingCostPercent/100),mid:(balance.mid+v.otherLiens)/(1-v.sellingCostPercent/100),high:(balance.high+v.otherLiens)/(1-v.sellingCostPercent/100)}:null;
 const gap=v.ownerAsk===null?null:{amount:v.ownerAsk-v.valueMid,percent:100*(v.ownerAsk/v.valueMid-1),position:v.ownerAsk>v.valueHigh?'above supplied range':v.ownerAsk<v.valueLow?'below supplied range':'within supplied range'};
 if(!equity){lower('Incomplete balance or lien evidence');}
 const suggestedDraft='Thanks for asking me to take a closer look at the property. I’d like to review recent comparable sales and walk through the home with you before discussing a pricing plan. What times would work for a no-obligation conversation? — Jared';
 return {version:ESTIMATOR_VERSION,asOf:v.asOf,value:{low:v.valueLow,mid:v.valueMid,high:v.valueHigh},balance,equity,breakEven,gap,rates,payments,rateEvidence,
  confidence:equity?confidence:'incomplete',limiting:[...new Set(limiting)],missing,warnings,assumptions,
  nextStep:missing[0]||'Review condition, comparable sales and the client’s timeline; agree on a pricing appointment.',draft:v.draft||suggestedDraft,
  notice:'Internal planning scenarios based on supplied facts and assumptions. Not an appraisal, lender payoff, verified equity, or prediction that this person will transact. Break-even excludes payoff interest and unentered fees.'};
}
export type DossierEstimate=ReturnType<typeof estimateDossier>;
