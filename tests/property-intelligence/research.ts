import assert from 'node:assert/strict';
import {mkdtemp,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {researchDB} from '../../lib/property-intelligence/db';
import {syncResearch} from '../../ops/property-intelligence/replica-research';
import {importEnrichment} from '../../ops/property-intelligence/enrichment';
import {rebuild} from '../../ops/property-intelligence/project';
import {project} from '../../lib/property-intelligence/model';
import {ownerResearch,ownerSearch} from '../../lib/property-intelligence/owner-queries';
async function main(){
 const url=new URL(process.env.PROPERTY_RESEARCH_DATABASE_URL!);assert.equal(url.hostname,'127.0.0.1');assert.equal(url.port,'55492');assert.equal(url.pathname,'/intelligence');
 const db=researchDB(),dir=await mkdtemp(join(tmpdir(),'research-'));await db.$executeRawUnsafe('TRUNCATE intelligence.replica_listing,intelligence.listing_transition,intelligence.recent_sale,intelligence.reviewed_market_exclusion,intelligence.county_enrichment');await db.$executeRaw`DELETE FROM intelligence.local_sync WHERE id='mls-research'`;
 const now=new Date(Date.now()-3000),at=now.toISOString();const file=join(dir,'snapshot.json');
 const row={id:'listing-a',county:'29095',address:'2 Test St',status:'Closed',closedOn:at.slice(0,10),listedOn:at.slice(0,10),propertyId:'29095:2',candidates:['29095:2'],fingerprint:'a'.repeat(64)};
 const input={checkedAt:at,inventoryRevision:'one',replicaRows:2,listings:[row]};await writeFile(file,JSON.stringify(input));assert.equal((await syncResearch(file))?.matched,1);assert.equal((await syncResearch(file)).unchanged,true);await rebuild();
 const [prop]=await db.$queryRaw<{projection:ReturnType<typeof project>}[]>`SELECT projection FROM intelligence.property WHERE id='29095:2'`;assert.equal(prop.projection.disposition,'recent_purchase');assert.equal(prop.projection.estimatedDebt,null);assert.equal(prop.projection.initialContribution,null);assert.equal('closedOn' in prop.projection,false);
 const [history]=await db.$queryRaw<{kind:string}[]>`SELECT kind FROM intelligence.listing_transition`;assert.equal(history.kind,'baseline');
 input.checkedAt=new Date(+now+1000).toISOString();input.listings.push({...row,id:'listing-b',status:'Active',propertyId:null,candidates:[]});await writeFile(file,JSON.stringify(input));await syncResearch(file);
 const events=await db.$queryRaw<{kind:string}[]>`SELECT kind FROM intelligence.listing_transition ORDER BY observed_at`;assert.deepEqual(events.map(e=>e.kind),['baseline','first_observed']);
 input.checkedAt=new Date(+now+2000).toISOString();input.listings=[];await writeFile(file,JSON.stringify(input));await syncResearch(file);assert.equal((await db.$queryRaw<{count:number}[]>`SELECT count(*)::int count FROM intelligence.listing_transition WHERE kind='removed'`)[0].count,2);
 // Re-evaluate the same snapshot after new inventory without inventing a market event.
 input.inventoryRevision='two';await writeFile(file,JSON.stringify(input));await syncResearch(file);assert.equal((await db.$queryRaw<{count:number}[]>`SELECT count(*)::int count FROM intelligence.listing_transition`)[0].count,4);
 const enrichment=join(dir,'enrichment.jsonl');const e={sourceId:'fixture',recordId:'one',propertyId:'29095:2',fingerprint:'b'.repeat(64),sourceDate:'2024-01-01T00:00:00Z',observedAt:at,retrievedAt:at,payload:{assessedValue:120000,assessmentYear:2024}};await writeFile(enrichment,JSON.stringify(e)+'\n');assert.equal((await importEnrichment(enrichment)).changed,1);assert.equal((await importEnrichment(enrichment)).changed,0);
 const detail=await ownerResearch(ownerSearch.parse({action:'detail',id:'29095:2'}));assert.ok('enrichments' in detail);
 assert.ok('history' in await ownerResearch(ownerSearch.parse({action:'summary'})));
 console.log('PASS: baseline vs new history, idempotence, missing is not sold, private closing evidence, no invented equity, enrichment fingerprinting, owner detail.');
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>researchDB().$disconnect());
