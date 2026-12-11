import {test} from 'node:test';import assert from 'node:assert/strict';
import {researchDB} from '../../lib/property-intelligence/db';import {propertyFacts} from '../../lib/leads/property-research-data';
test('tax balance corrections create updates; replica heartbeat timestamps do not',async()=>{
 assert.equal(process.env.PROPERTY_RESEARCH_DATABASE_URL,'postgresql://postgres@127.0.0.1:55492/intelligence');const db=researchDB();const [row]=await db.$queryRaw<{id:string;projection:Record<string,unknown>}[]>`SELECT id,projection FROM intelligence.property WHERE id='29095:2'`;
 const original=structuredClone(row.projection);try{
 const projection={...original,taxes:[{taxYear:2025,amountDue:100,status:'unpaid',dueOn:'2025-12-01',checkedOn:'2026-12-11'}]};
 await db.$executeRaw`UPDATE intelligence.property SET projection=${JSON.stringify(projection)}::jsonb WHERE id=${row.id}`;const [before]=await propertyFacts([row.id]);
 await db.$executeRaw`UPDATE intelligence.property SET projection=jsonb_set(projection,'{listing,checkedAt}',to_jsonb(now()::text)) WHERE id=${row.id}`;const [heartbeat]=await propertyFacts([row.id]);assert.equal(heartbeat.fingerprint,before.fingerprint);
 await db.$executeRaw`UPDATE intelligence.property SET projection=jsonb_set(projection,'{taxes,0,amountDue}','200'::jsonb) WHERE id=${row.id}`;const [correction]=await propertyFacts([row.id]);assert.notEqual(correction.fingerprint,before.fingerprint);
 }finally{await db.$executeRaw`UPDATE intelligence.property SET projection=${JSON.stringify(original)}::jsonb WHERE id=${row.id}`;await db.$disconnect();}
});
