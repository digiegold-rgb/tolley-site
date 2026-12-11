/** Read-only deployment evidence; emits aggregate counts, never owner records. */
import {researchDB} from '../../lib/property-intelligence/db';
import {criteriaSchema} from '../../lib/leads/property-research-types';
import {propertyRevision,searchResearch,propertyEvidence} from '../../lib/leads/property-research-data';
async function main(){const start=Date.now();const db=researchDB();const rows=await db.$queryRaw<{properties:number;geography:number}[]>`SELECT (SELECT count(*)::int FROM intelligence.property) properties,(SELECT count(*)::int FROM intelligence.property_geography) geography`;
 const first=await searchResearch(criteriaSchema.parse({mode:'inventory'}));const next=first.nextCursor?await searchResearch(criteriaSchema.parse({mode:'inventory'}),first.nextCursor):null;
 if(first.items.length!==50||next?.items.length!==50||next.items.some(p=>first.items.some(q=>q.id===p.id)))throw Error('Inventory pagination failed');
 const candidate=first.items[0];const detail=await propertyEvidence(candidate.id);if(detail.property.id!==candidate.id)throw Error('Evidence mismatch');
 const geo=await searchResearch(criteriaSchema.parse({mode:'inventory',city:'Kansas City'}));
 console.log(JSON.stringify({counts:rows[0],firstPage:first.items.length,nextPage:next.items.length,verifiedCityResults:geo.items.length,evidenceAvailable:true,revision:await propertyRevision(),durationMs:Date.now()-start}));}
main().catch(e=>{console.error('Deployment data check failed',e instanceof Error?e.name:'unknown');process.exitCode=1;}).finally(()=>researchDB().$disconnect());
