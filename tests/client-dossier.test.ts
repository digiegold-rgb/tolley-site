import test from 'node:test';
import assert from 'node:assert/strict';
import {dossierInput,estimateDossier,remainingBalance} from '../lib/client-dossiers/estimate';
import {example} from './client-dossier-fixture';
const now=new Date('2026-12-04T18:00:00Z');
test('amortization, zero rate, paid off, and tiny rates are stable',()=>{
 assert.ok(Math.abs(remainingBalance(250000,6.5,60,360)-234027.44)<1);
 assert.equal(remainingBalance(100000,0,180,360),50000);
 assert.equal(remainingBalance(100000,5,361,360),0);
 assert.equal(remainingBalance(0,5,10,360),0);
 assert.ok(Math.abs(remainingBalance(100000,1e-12,180,360)-50000)<0.001);
 assert.throws(()=>remainingBalance(100000,5,2,0));assert.throws(()=>remainingBalance(NaN,5,2,360));
});
test('reference example remains a scenario with low confidence and source evidence',()=>{
 const v=estimateDossier(example,now);assert.equal(Math.round(v.balance!.mid),113429);assert.equal(Math.round(v.equity!.mid),216571);assert.equal(v.confidence,'low');assert.ok(v.rateEvidence?.sha256);assert.equal(v.gap?.position,'above supplied range');
});
test('known zero is not replaced with guessed debt',()=>{
 const v=estimateDossier({...example,loanMode:'original_loan',principal:0},now);assert.equal(v.balance?.mid,0);assert.equal(v.equity?.mid,330000);
 assert.equal(estimateDossier({...example,loanMode:'original_loan',principal:0,loanDate:'1960-01-01'},now).balance?.mid,0);
});
test('unknown or later loan changes withhold original-loan results',()=>{
 for(const loanChanges of ['unknown','later_loan']){const v=estimateDossier({...example,loanChanges},now);assert.equal(v.balance,null);assert.equal(v.equity,null);assert.equal(v.breakEven,null);assert.equal(v.confidence,'incomplete');}
 const current=estimateDossier({...example,loanMode:'current_balance',principal:100000,loanDate:'2026-12-04',loanChanges:'later_loan'},now);assert.equal(current.balance?.mid,100000);
});
test('missing liens or costs never become zero by default',()=>{
 const v=estimateDossier({...example,otherLiens:null,sellingCostPercent:null},now);assert.equal(v.equity,null);assert.equal(v.breakEven,null);
 assert.equal(estimateDossier({...example,sellingCostPercent:null},now).breakEven,null);
});
test('invalid ranges, dates, absent permission, costs and missing price fail closed',()=>{
 for(const change of [{valueLow:400000},{purchasePrice:null},{loanDate:'2026-12-20'},{valueDate:'2026-02-30'},{analysisRequested:false},{sellingCostPercent:100},{principal:Infinity},{sellingCostsSource:''}])assert.equal(dossierInput.safeParse({...example,...change}).success,false,JSON.stringify(change));
 assert.throws(()=>estimateDossier({...example,asOf:'2027-01-01'},now));
 assert.equal(dossierInput.safeParse({...example,termMonths:180}).success,false);
 assert.equal(dossierInput.safeParse({...example,termMonths:180,rateMode:'provided',rate:4}).success,true);
});
test('missing historical month and stale evidence are explicit',()=>{
 const v=estimateDossier({...example,loanDate:'1960-01-01'},now);assert.equal(v.balance,null);assert.ok(v.missing.some(x=>x.includes('No PMMS')));
 const stale=estimateDossier({...example,valueDate:'2025-01-01'},now);assert.ok(stale.warnings.some(x=>x.includes('30 days')));
 const lookahead=estimateDossier({...example,asOf:'2018-06-01',requestDate:'2018-06-01',valueDate:'2018-06-01',loanDate:'2018-06-01'},now);assert.equal(lookahead.balance,null);
});
