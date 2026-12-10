import test from 'node:test';
import assert from 'node:assert/strict';
import {inquiryProfile,replyText} from '../lib/leads/inquiry-profile';
const statement=(text:string)=>({text,receivedAt:'2026-12-10T02:27:56Z',source:'inbound_email' as const,sourceRef:'fixture',messageId:'fixture'});
test('rental inquiry preserves unknown underwriting inputs and Central call date',()=>{
 const p=inquiryProfile([statement('How is your tomorrow? Can we try a call? I am looking at single-family homes for long-term rental investment in the Kansas City area, provided the numbers work. Strong tenant demand, low vacancy and appreciation; keep taxes, insurance and maintenance in check.')]);
 assert.equal(p.buyerType,'investor');assert.equal(p.propertyType,'Single-family');assert.equal(p.market,'Kansas City area');
 assert.equal(p.callRequest?.date,'2026-12-10');assert.equal(p.budget,null);assert.equal(p.targetReturn,null);assert.equal(p.financing,null);assert.deepEqual(p.neighborhoods,[]);
 assert.equal(p.matchingStatus,'needs_qualification');assert.equal(p.statedConsiderations.length,6);
});
test('quoted agent questions and negative investment language are not buying criteria',()=>{
 assert.equal(inquiryProfile([statement('I do not want an investment property.\nOn Mon, Agent wrote:\nDo you want long-term rental investment?')]).buyerType,'unspecified');
 assert.equal(replyText('Thanks.\n> I want a rental investment'),'Thanks.');
});
