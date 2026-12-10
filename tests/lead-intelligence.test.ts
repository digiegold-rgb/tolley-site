import test from 'node:test';
import {researchNextStep} from '../lib/leads/grid-research';
import assert from 'node:assert/strict';
import {intakeSchema,phoneAnchor,identityDecision,enrichmentSchema,makeBrief,campaignSchema} from '../lib/leads/intelligence-policy';
test('reject name-only and missing inbound evidence',()=>{
 assert.equal(intakeSchema.safeParse({name:'Example',role:'seller',source:'manual',sourceRef:'1',inquiryAt:new Date().toISOString()}).success,false);
});
test('normalize US phone without treating garbage as identity',()=>{assert.equal(phoneAnchor('(816) 555-0123'),'+18165550123');assert.throws(()=>phoneAnchor('123'));});
test('vendor 200 cannot override a conflicting name',()=>{assert.equal(identityDecision({name:'Bill Dennis',phone:'+18165550123'},{name:'Other Person',phones:['+18165550123'],emails:[]}), 'conflict');});
test('even matching anchors need review',()=>{assert.equal(identityDecision({name:'Bill Dennis',email:'bill@example.com'},{name:'William Dennis',emails:['bill@example.com'],phones:[]}), 'review');});
test('strip no protected fields silently: reject unexpected keys',()=>{assert.equal(enrichmentSchema.safeParse({identity:'unconfirmed',facts:[],unknowns:[],age:65}).success,false);});
test('brief separates unconfirmed evidence from facts',()=>{
 const result=makeBrief({name:'Example',role:'seller',source:'manual',sourceRef:'test',inquiryAt:new Date().toISOString(),comments:'',permissionEvidence:'Requested a selling plan',email:'test@example.com'}, {identity:'no_match',facts:[],unknowns:['No verified identity match']});
 assert.equal(result.facts.length,0);assert.equal(result.questions.length,5);assert.equal(result.identity,'no_match');
});
test('campaign cannot exceed approved limits or reorder cadence',()=>{
 const c={name:'Seller plan',offer:'personalized_selling_plan',cities:['Independence'],newProspectsPerDay:5,messagesPerDay:15,steps:[0,3,8].map(day=>({day,channel:'email',body:'Request your personal selling plan.'}))};
 assert.equal(campaignSchema.safeParse(c).success,true);assert.equal(campaignSchema.safeParse({...c,messagesPerDay:16}).success,false);
 assert.equal(campaignSchema.safeParse({...c,steps:[...c.steps].reverse()}).success,false);
});
test('selling an investment property retains seller call questions',()=>{
 const b=makeBrief({name:'Example',role:'seller',source:'manual',sourceRef:'test',inquiryAt:new Date().toISOString(),comments:'I want to sell my investment property.',permissionEvidence:'Requested a selling plan',email:'test@example.com'},{identity:'unconfirmed',facts:[],unknowns:[]});
 assert.equal(b.profile.buyerType,'unspecified');assert.ok(b.questions.includes('What property are you considering selling?'));
});

test('MLS presence and current status are never seller availability',()=>{
 assert.match(researchNextStep({present:false,status:'Expired'},true),/unknown/);
 assert.match(researchNextStep({present:true,status:'Active'},true),/Listed with a broker/);
 assert.match(researchNextStep({present:true,status:'Closed'},true),/not a verified sale price/);
 assert.match(researchNextStep({present:true,status:'Active'},false),/Wait for a fresh/);
});
