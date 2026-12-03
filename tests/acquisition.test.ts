import {test} from 'node:test';
import assert from 'node:assert/strict';
import {preferencesSchema,canFollowUp,campaignUrl,validAcquisitionEmail} from '../lib/acquisition/policy';
test('only explicit consent and valid shared criteria enter the workflow',()=>{
 assert.equal(preferencesSchema.parse({}).emailUpdates,false);
 for(const v of [{emailUpdates:'true'},{budgetMax:-1},{budgetMax:Infinity},{state:'CA'},{estimatedIncome:120000}])assert.equal(preferencesSchema.safeParse(v).success,false);
});
test('unconfirmed, stopped, contacted and weekly-capped leads cannot receive follow-up',()=>{
 const v={consent:true,confirmed:true,stopped:false,leadStatus:'new',sentLastWeek:0};assert.equal(canFollowUp(v),true);
 for(const change of [{consent:false},{confirmed:false},{stopped:true},{leadStatus:'contacted'},{leadStatus:'won'},{sentLastWeek:2}])assert.equal(canFollowUp({...v,...change}),false);
});
test('buyer and seller campaign attribution stays on owned destinations',()=>{
 const buyer=new URL(campaignUrl('linkedin','buy','kc-weekly'));assert.equal(buyer.pathname,'/housing/search');assert.equal(buyer.searchParams.get('utm_source'),'linkedin');assert.equal(new URL(campaignUrl('facebook','sell','kc-weekly')).pathname,'/housing/sell');
});

test('public inquiry email accepts a single mailbox, never recipient lists or headers',()=>{
 assert.equal(validAcquisitionEmail('buyer@example.invalid'),true);
 for(const value of ['a@example.com,b@example.com','Person <a@example.com>','a@example.com\r\nBcc: b@example.com','not an email'])assert.equal(validAcquisitionEmail(value),false);
});
