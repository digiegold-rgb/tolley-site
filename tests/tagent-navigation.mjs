import assert from 'node:assert/strict';
import ts from 'typescript';
import {readFileSync} from 'node:fs';
const root=new URL('../',import.meta.url);
function load(path,stubs={}) {const m={exports:{}};const code=ts.transpileModule(readFileSync(new URL(path,root),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;new Function('require','module','exports',code)(name=>{assert.ok(name in stubs, name);return stubs[name]},m,m.exports);return m.exports;}
const {toolDestination,pricingSelection,pricingDestination}=load('lib/leads/navigation.ts');
for(const bad of [null,'//evil.test/leads/tools','https://evil.test/leads/tools','/leads/tools/../../admin','/leads/tools\\evil','/leads/tools\r\nX:1'])assert.equal(toolDestination(bad),'/leads/tools');
assert.equal(toolDestination('/leads/tools/revenue?year=2026'),'/leads/tools/revenue?year=2026');
assert.equal(toolDestination('/leads/tools/mls?county=Clay&county=Cass'),'/leads/tools/mls?county=Clay&county=Cass');
for(const tier of ['starter','pro','team'])for(const interval of ['monthly','annual']){const dest=pricingDestination(tier,interval);const callback=new URL('https://tolley.invalid/signup?callbackUrl='+encodeURIComponent(dest)).searchParams.get('callbackUrl');assert.equal(callback,dest);assert.deepEqual(pricingSelection(tier,interval),{tier,interval});}
assert.deepEqual(pricingSelection(['pro'],'bad'),{tier:null,interval:'monthly'});
let query;const now=new Date();const fixture={id:'task',dueDate:now,completedAt:null,createdAt:now,updatedAt:now,Lead:null,Client:{firstName:'Test'},Deal:null};
const {loadCrmTasks}=load('lib/leads/crm-task-query.ts',{'@/lib/prisma':{prisma:{crmTask:{findMany:async q=>{query=q;return [fixture];}}}}});
const tasks=await loadCrmTasks('mine',{subscriberId:'other'});assert.equal(query.where.subscriberId,'mine');assert.equal(tasks[0].client.firstName,'Test');assert.equal(tasks[0].dueDate,now.toISOString());
const {dailyBounds}=load('lib/leads/daily-plan.ts');
for(const [date,hours] of [['2026-03-08T18:00:00Z',23],['2026-11-01T18:00:00Z',25]]){const {start,end}=dailyBounds(new Date(date));assert.equal((end-start)/3600000,hours);}
console.log('Navigation destinations, invalid inputs, plan selections, task query ownership/serialization and Chicago DST passed.');
