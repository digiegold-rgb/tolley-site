import assert from 'node:assert/strict';
import {publicRouteInventory} from '../lib/company/routes';
assert.ok(!publicRouteInventory().some(r=>r.path==='/agent/billma'));
import {readFileSync} from 'node:fs';
import {publicInvestorStudy} from '../lib/leads/investor-public';
import type {InvestorReport} from '../lib/leads/investor-research';
const report=JSON.parse(readFileSync(process.argv[2],'utf8')) as InvestorReport;
report.leadId='SECRET_LEAD';report.briefId='SECRET_BRIEF';report.criteriaHash='SECRET_HASH';report.mandate.sources=[{messageId:'SECRET_MESSAGE',receivedAt:new Date().toISOString(),text:'SECRET_EMAIL_BODY'}];report.limitations=['SECRET_INTERNAL_NOTE'];
const c=report.candidates[0];c.selectionReasons=['SECRET_SELECTION_NOTE'];c.missing=['SECRET_REVIEW'];c.rentEvidence.comparables=[{mlsId:'SECRET_LEASE_ID',address:'SECRET_LEASE_ADDRESS',city:'KC',zip:'64111',ask:2000,beds:3,distanceMiles:1,modifiedAt:c.modifiedAt,attribution:'PRIVATE'}];
const payload={mlsId:c.mlsId,status:'Active',address:c.address,city:c.city,state:c.state,zip:c.zip,price:c.price,beds:c.beds,baths:c.baths,sqft:c.sqft,propertyType:'Residential',propertySubType:'Single Family Residence',listingOffice:'Fixture office',listingAgent:'Fixture agent',attributionContact:'fixture@example.invalid',sourceModifiedAt:c.modifiedAt};
const feed={checkedAt:new Date(),available:true};
const result=publicInvestorStudy(report,feed,[{payload}],true);
assert.equal(result.candidates.length,1);assert.equal(result.areas.length,report.areas.length);assert.ok(!JSON.stringify(result).includes('SECRET_'));assert.equal(result.candidates[0].rentEvidence.median,null);
for(const [f,rows,enabled] of [[{...feed,available:false},[{payload}],true],[{...feed,checkedAt:new Date(0)},[{payload}],true],[feed,[{payload}],false],[feed,[],true],[feed,[{payload:{...payload,status:'Closed'}}],true],[feed,[{payload:{...payload,price:c.price+1}}],true],[feed,[{payload:{...payload,sourceModifiedAt:new Date(Date.parse(c.modifiedAt)+1000).toISOString()}}],true],[feed,[{payload:{...payload,privateRemarks:'SECRET'}}],true]] as const){const v=publicInvestorStudy(report,f,[...rows],enabled);assert.equal(v.candidates.length,0);assert.equal(v.areas.length,report.areas.length);}
console.log('PASS public projection: private content omitted; fresh permission, status, revision and price checks; areas retained during outage.');
