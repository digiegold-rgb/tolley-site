import {test} from 'node:test';import assert from 'node:assert/strict';
import {researchPlan,localResearchModel} from '../../lib/leads/property-research-copilot';
import {criteriaSchema,commandSchema} from '../../lib/leads/property-research-types';
test('planner accepts only bounded read operations',()=>{
 assert.equal(researchPlan.safeParse({operation:'sql',query:'DROP TABLE Lead'}).success,false);
 assert.equal(researchPlan.safeParse({operation:'search',criteria:{county:'29095',sql:'SELECT *'}}).success,false);
 assert.equal(researchPlan.safeParse({operation:'detail',ids:Array(4).fill('29095:1')}).success,false);
 assert.equal(researchPlan.safeParse({operation:'search',criteria:{county:'29095',owner:'llc'}}).success,true);
 assert.equal(commandSchema.safeParse({action:'promote',propertyId:'29095:1',ownerEmail:'injected@example.invalid'}).success,false);
});
test('financial unknowns and geography do not broaden silently',()=>{
 assert.equal(criteriaSchema.parse({}).budget,null);
 assert.equal(criteriaSchema.safeParse({zip:'unknown'}).success,false);
 assert.equal(criteriaSchema.safeParse({bounds:{west:-93,east:-96,south:38,north:40}}).success,false);
 assert.equal(criteriaSchema.safeParse({minUnits:4,maxUnits:1}).success,false);
});
test('private research never falls back to an external model',()=>{
 const old={...process.env};try{process.env.PROPERTY_RESEARCH_LLM_KEY='isolated-test-only';process.env.LLM_PUBLIC_CHAT_MODEL='Qwen/Qwen3.6-27B';for(const url of ['https://api.openai.com/v1/chat/completions','https://llm.tolley.io.evil.example/v1/chat/completions','https://llm.tolley.io/v1/chat/completions?proxy=cloud','http://llm.tolley.io/v1/chat/completions']){process.env.LLM_PUBLIC_CHAT_URL=url;assert.equal(localResearchModel(),false);}process.env.LLM_PUBLIC_CHAT_URL='https://llm.tolley.io/v1/chat/completions';assert.equal(localResearchModel(),true);process.env.LLM_PUBLIC_CHAT_MODEL='gpt-4o';assert.equal(localResearchModel(),false);}finally{for(const k of ['LLM_PUBLIC_CHAT_URL','PROPERTY_RESEARCH_LLM_KEY','LLM_PUBLIC_CHAT_MODEL']){if(old[k]===undefined)delete process.env[k];else process.env[k]=old[k];}}
});
