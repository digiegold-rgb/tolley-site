import {createReadStream} from 'node:fs';
import {createInterface} from 'node:readline';
import {z} from 'zod';
import {researchDB} from '../../lib/property-intelligence/db';
const schema=z.object({sourceId:z.string().max(100),recordId:z.string().max(200),propertyId:z.string().max(310).nullable(),fingerprint:z.string().regex(/^[a-f0-9]{64}$/),sourceDate:z.string().datetime({offset:true}).nullable(),observedAt:z.string().datetime({offset:true}),retrievedAt:z.string().datetime({offset:true}),payload:z.record(z.string(),z.unknown())}).strict();
export async function importEnrichment(file:string){
 const db=researchDB();let count=0;let batch:z.infer<typeof schema>[]=[];
 // Each source's missing check happens only after its complete staged snapshot.
 return db.$transaction(async tx=>{
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(817635)`;
  await tx.$executeRawUnsafe('CREATE TEMP TABLE enrichment_incoming (LIKE intelligence.county_enrichment INCLUDING DEFAULTS) ON COMMIT DROP');
  const flush=async()=>{if(!batch.length)return;await tx.$executeRaw`INSERT INTO enrichment_incoming(source_id,record_id,property_id,fingerprint,source_date,observed_at,retrieved_at,payload)
   SELECT "sourceId","recordId","propertyId",fingerprint,"sourceDate","observedAt","retrievedAt",payload FROM jsonb_to_recordset(${JSON.stringify(batch)}::jsonb) AS r("sourceId" text,"recordId" text,"propertyId" text,fingerprint text,"sourceDate" timestamptz,"observedAt" timestamptz,"retrievedAt" timestamptz,payload jsonb)`;count+=batch.length;batch=[];};
  for await(const line of createInterface({input:createReadStream(file),crlfDelay:Infinity})){if(!line.trim())continue;batch.push(schema.parse(JSON.parse(line)));if(batch.length>=2000)await flush();}await flush();
  if(!count)throw Error('Empty enrichment snapshot');
  await tx.$executeRawUnsafe(`INSERT INTO intelligence.county_feed(source_id,retrieved_at,rows) SELECT source_id,max(retrieved_at),count(*)::int FROM enrichment_incoming GROUP BY source_id ON CONFLICT(source_id) DO UPDATE SET retrieved_at=excluded.retrieved_at,rows=excluded.rows`);
  const changed=await tx.$executeRawUnsafe(`INSERT INTO intelligence.county_enrichment SELECT * FROM enrichment_incoming ON CONFLICT(source_id,record_id) DO UPDATE SET property_id=excluded.property_id,fingerprint=excluded.fingerprint,source_date=excluded.source_date,observed_at=excluded.observed_at,retrieved_at=excluded.retrieved_at,missing_since=NULL,payload=excluded.payload WHERE intelligence.county_enrichment.fingerprint<>excluded.fingerprint OR intelligence.county_enrichment.missing_since IS NOT NULL`);
  const missing=await tx.$executeRawUnsafe(`UPDATE intelligence.county_enrichment e SET missing_since=now() WHERE missing_since IS NULL AND source_id IN(SELECT DISTINCT source_id FROM enrichment_incoming) AND NOT EXISTS(SELECT 1 FROM enrichment_incoming n WHERE n.source_id=e.source_id AND n.record_id=e.record_id)`);
  await tx.$executeRaw`INSERT INTO intelligence.local_sync(id,checked_at,receipt) VALUES('county-enrichment',now(),${JSON.stringify({rows:count,changed,missing})}::jsonb) ON CONFLICT(id) DO UPDATE SET checked_at=excluded.checked_at,receipt=excluded.receipt`;
  return {rows:count,changed,missing};
 },{timeout:1800000});
}
