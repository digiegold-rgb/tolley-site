import {test} from 'node:test';import assert from 'node:assert/strict';import {mkdtemp,writeFile,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {importGeography} from '../../ops/property-intelligence/geography';import {researchDB} from '../../lib/property-intelligence/db';
test('geography withholds conflicting rows and atomically retains a good snapshot on malformed input',async()=>{
 assert.equal(process.env.PROPERTY_RESEARCH_DATABASE_URL,'postgresql://postgres@127.0.0.1:55492/intelligence');const dir=await mkdtemp(join(tmpdir(),'tagent-geography-')),file=join(dir,'rows.jsonl'),db=researchDB();
 try{const row={property_id:'29095:geo-valid',city:'Fixture city',postal_code:'64101',source_id:'jackson-assessor-stable',observed_at:new Date().toISOString(),source_url:'https://example.invalid/fixture'};await writeFile(file,[row,{...row,property_id:'29095:geo-conflict',city:'One'},{...row,property_id:'29095:geo-conflict',city:'Two'}].map(x=>JSON.stringify(x)).join('\n'));
 assert.deepEqual(await importGeography(file),{rows:3,saved:1});assert.equal((await db.$queryRaw<{n:number}[]>`SELECT count(*)::int n FROM intelligence.property_geography`)[0].n,1);
 await writeFile(file,JSON.stringify({...row,postal_code:'unknown'}));await assert.rejects(importGeography(file));assert.equal((await db.$queryRaw<{n:number}[]>`SELECT count(*)::int n FROM intelligence.property_geography`)[0].n,1);
 }finally{await db.$executeRaw`DELETE FROM intelligence.property_geography WHERE property_id LIKE '29095:geo-%'`;await db.$disconnect();await rm(dir,{recursive:true});}
});
