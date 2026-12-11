import test from 'node:test';
import assert from 'node:assert/strict';
import {project,balance,economics,observationSchema,type Payload,type Observation} from '../../lib/property-intelligence/model';
import {activityMetrics} from '../../ops/property-intelligence/summary';
import {normalize} from '../../ops/property-intelligence/download';
const now=new Date('2026-12-10T20:00:00Z');
const event=(payload:Payload,id=payload.kind,date='2026-01-01T00:00:00Z'):Observation=>({sourceId:'test',recordId:id,county:'29095',parcel:'A',effectiveAt:date,recordedAt:date,sourceUrl:'https://example.org/record',match:'exact_parcel',deleted:false,payload});
const home=event({kind:'inventory',address:'10 Example St',residential:true,units:1,newConstruction:false,lat:39,lng:-94,aliases:[],buildingCount:1});
const purchase=event({kind:'ownership',owner:'Test',ownerType:'individual',transferType:'purchase',price:200000,purchasedOn:'2026-01-01',rentalVerified:null});
const tax=(year:number,status:'paid'|'unpaid'|'disputed'='unpaid')=>event({kind:'tax',taxYear:year,amountDue:status==='paid'?0:2000,status,dueOn:`${year}-01-01`,checkedOn:'2026-12-10'},'tax'+year);
test('inventory missing, ambiguous, and multiunit properties are not acquisition candidates',()=>{assert.equal(project([],now).disposition,'outside_scope');assert.equal(project([{...home,match:'review'}],now).address,null);assert.equal(project([event({...home.payload,units:10} as Payload)],now).disposition,'outside_scope');});
test('recent purchases hidden until tax evidence overrides, active listings always excluded',()=>{assert.equal(project([home,purchase],now).disposition,'recent_purchase');assert.equal(project([home,purchase,tax(2025)],now).disposition,'research');assert.equal(project([home,purchase,tax(2025),event({kind:'listing',listingId:'L',episodeId:'L',status:'active',listedOn:'2026-01-01',checkedAt:now.toISOString()})],now).disposition,'marketed');});
test('unknown financing never treated as paid off',()=>{assert.equal(project([home],now).financing,'unknown');assert.equal(project([home],now).estimatedDebt,null);const paid=event({kind:'financing',status:'paid_off',completeLienSearch:true,checkedOn:'2026-12-01'});assert.equal(project([home,paid],now).disposition,'paid_off');assert.equal(project([home,paid,tax(2025)],now).disposition,'research');assert.equal(project([home,event({...paid.payload,checkedOn:'2025-01-01'} as Payload)],now).financing,'unknown');});
test('corrected and paid taxes reduce priority, years deduplicate, disputed taxes do not override',()=>{const paid={...tax(2025,'paid'),recordedAt:'2026-12-09T00:00:00Z'};assert.equal(project([home,tax(2025),tax(2025),tax(2024),tax(2023)],now).taxPriority,3);assert.equal(project([home,tax(2025),paid],now).taxPriority,0);assert.equal(project([home,purchase,tax(2025,'disputed')],now).disposition,'recent_purchase');});
test('probate requires corroboration; closure removes override',()=>{const unverified=event({kind:'probate',status:'unconfirmed',corroboratingRecord:null});assert.equal(project([home,purchase,unverified],now).override,false);const verified=event({kind:'probate',status:'confirmed',corroboratingRecord:'Court 123'});assert.equal(project([home,purchase,verified],now).override,true);assert.equal(project([home,purchase,verified,{...event({kind:'probate',status:'closed',corroboratingRecord:'Court 123'}),recordedAt:now.toISOString()}],now).override,false);});
test('zero-rate, amortization, and payoff math',()=>{assert.equal(balance(120000,0,120,60),60000);assert.equal(balance(100000,6,360,360),0);assert.ok(balance(100000,6,360,12)>98000);assert.throws(()=>balance(100,NaN,360,10));});
test('refinances replace loans, releases clear them but do not assert paid-off status',()=>{const loan=event({kind:'loan',loanId:'one',principal:180000,annualRate:6,termMonths:360,firstPayment:'2026-02-01',purpose:'purchase',fixedRate:true,replaces:[]});const refinance=event({...loan.payload,loanId:'two',purpose:'refinance',replaces:['one']} as Payload,'refinance','2026-05-01T00:00:00Z');const p=project([home,purchase,loan,refinance],now);assert.equal(p.loans.length,1);assert.equal(p.initialContribution,20000);assert.equal(p.estimatedDebt,null);const released=project([home,loan,event({kind:'release',loanId:'one'},'release','2026-06-01T00:00:00Z')],now);assert.equal(released.loans.length,0);assert.equal(released.financing,'unknown');});
test('tombstones and future observations do not leak into current projection',()=>{assert.equal(project([home,{...purchase,deleted:true}],now).owner,null);assert.equal(project([home,{...purchase,effectiveAt:'2027-01-01T00:00:00Z'}],now).owner,null);});
test('parcel split retires acquisition identity',()=>{const p=project([home,event({kind:'parcel_change',successors:['B','C'],reason:'split'})],now);assert.equal(p.disposition,'outside_scope');assert.equal(p.retired,true);});
test('blank financial assumptions stay incomplete, flip and rental calculations separate',()=>{const s={purchase:100000,closing:3000,repairs:25000,holding:6000,resale:180000,selling:12000,rent:1800,monthlyOperating:650,monthlyDebt:500,cashInvested:40000};assert.deepEqual(economics(s),{flipProfit:34000,monthlyCashFlow:650,cashOnCashPct:19.5});assert.equal(economics({...s,repairs:null}).flipProfit,null);assert.equal(economics({...s,cashInvested:0}).cashOnCashPct,null);});
test('insufficient listing history never creates seasonality or daily counts',()=>{assert.equal(activityMetrics([],null,null,now).newToday,null);assert.equal(activityMetrics([],'2026-12-01','2026-12-10',now).dailyAverage,null);assert.equal(activityMetrics([],'2026-12-01','2026-12-10',now).busiestMonth,null);});
test('Chicago dates, daily denominator, and history-gated seasonality',()=>{const r=activityMetrics([{day:'2026-12-10',first:2,relisted:1},{day:'2026-11-20',first:29,relisted:1}],'2023-01-01','2026-12-10',now);assert.equal(r.newToday,2);assert.equal(r.dailyAverage,1);assert.equal(r.busiestMonth,null);});
test('source mappings reject prototype pollution and schemas reject unrelated data',()=>{assert.throws(()=>normalize({}, {'__proto__.polluted':{value:true}}));assert.equal(observationSchema.safeParse({...home,sourceId:undefined,county:'00000'}).success,false);});
test('assessor snapshot does not invent a purchase, and unknown units stay out of candidates',()=>{
 const snapshot=event({kind:'ownership',owner:'Example LLC',ownerType:'llc',transferType:'snapshot',price:null,purchasedOn:null,rentalVerified:null});
 const p=project([home,snapshot],now);assert.equal(p.recentPurchase,false);assert.equal(p.initialContribution,null);
 assert.equal(project([event({...home.payload,units:null,residential:null} as Payload)],now).disposition,'needs_review');
 assert.equal(project([{...home,recordedAt:'2023-01-01T00:00:00Z',effectiveAt:'2023-01-01T00:00:00Z'}],now).disposition,'needs_review');
});

test('MLS closing date is a separate 24-calendar-month screen with active precedence and evidence overrides',()=>{
 assert.equal(project([home],now,{closedOn:'2024-12-10'}).disposition,'recent_purchase');
 assert.equal(project([home],now,{closedOn:'2024-12-09'}).disposition,'research');
 assert.equal(project([home],now,{closedOn:'2027-01-01'}).disposition,'research');
 assert.equal(project([home,tax(2025)],now,{closedOn:'2026-01-01'}).disposition,'research');
 assert.equal(project([home,tax(2025)],now,{closedOn:'2026-01-01',checkedAt:now.toISOString()}).disposition,'marketed');
 assert.equal(project([home,purchase],now,{closedOn:'2020-01-01'}).disposition,'recent_purchase');
 assert.equal(project([home],now,{closedOn:'2026-01-01'}).owner,null);
});
