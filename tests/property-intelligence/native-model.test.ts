import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {mergePortfolio} from '../../lib/leads/portfolio-import';
import {newProperty} from '../../lib/bob/portfolio';
import {marketMetrics,type MarketDay} from '../../lib/leads/market-metrics';
import {tagentCompletion} from '../../lib/leads/copilot-model';
test('import keeps existing values and deduplicates IDs and normalized addresses',()=>{
 const a={...newProperty('1 Main St','one'),purchase:120000};const b={...newProperty(' 1 MAIN   ST ','two'),purchase:5};const c=newProperty('2 Main St','three');
 const merged=mergePortfolio([a],[b,c,{...c,id:'four'}]);assert.equal(merged.properties.length,2);assert.equal(merged.properties[0].purchase,120000);assert.equal(merged.duplicates.length,2);
});
test('market averages require complete days; missing collection is not zero',()=>{
 const days:MarketDay[]=Array.from({length:30},(_,i)=>({day:new Date(Date.UTC(2026,10,11+i)).toISOString().slice(0,10),newListings:2,returns:1,unclassified:50,complete:true}));
 assert.equal(marketMetrics(days,'2026-12-11').dailyAverage,3);assert.equal(marketMetrics(days.slice(1),'2026-12-11').dailyAverage,null);days[1].complete=false;assert.equal(marketMetrics(days,'2026-12-11').dailyAverage,null);assert.equal(marketMetrics(days,'2026-12-11').busiestMonth,null);
});
test('T-Agent-owned screens cannot introduce HQ links or API dependencies',()=>{
 function files(dir:string):string[]{return readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(join(dir,e.name)):/\.tsx?$/.test(e.name)?[join(dir,e.name)]:[]);}
 for(const path of [...files('components/leads'),...files('app/leads')])assert.doesNotMatch(readFileSync(path,'utf8'),/(?:href\s*=\s*["']|fetch\(["']|redirect\(["'])\/(?:api\/)?hq(?:[/?"'])/,path);
});
test('general co-pilot uses controlled local endpoint and fails closed',async()=>{
 const old=global.fetch,env={...process.env};let calls=0;
 try{process.env.LLM_PUBLIC_CHAT_URL='https://llm.tolley.io/v1/chat/completions';process.env.LLM_PUBLIC_CHAT_MODEL='Qwen/Qwen3.6-27B';process.env.PROPERTY_RESEARCH_LLM_KEY='test';
 global.fetch=async(url,init)=>{calls++;assert.equal(url,process.env.LLM_PUBLIC_CHAT_URL);const b=JSON.parse(String(init?.body));assert.equal(b.disable_fallbacks,true);assert.deepEqual(b.fallbacks,[]);return Response.json({choices:[{message:{content:'OK'}}],usage:{total_tokens:2}});};
 assert.equal((await tagentCompletion([{role:'user',content:'Hello'}])).text,'OK');
 process.env.LLM_PUBLIC_CHAT_URL='https://example.invalid';await assert.rejects(()=>tagentCompletion([]));assert.equal(calls,1);
 }finally{global.fetch=old;for(const key of ['LLM_PUBLIC_CHAT_URL','LLM_PUBLIC_CHAT_MODEL','PROPERTY_RESEARCH_LLM_KEY']){if(env[key]===undefined)delete process.env[key];else process.env[key]=env[key];}}
});
