import {createReadStream} from 'node:fs';
import {createInterface} from 'node:readline';
import {z} from 'zod';
import {researchDB} from '../../lib/property-intelligence/db';
const row=z.object({property_id:z.string().regex(/^\d{5}:.+/),city:z.string().max(100).nullable(),postal_code:z.string().regex(/^\d{5}$/).nullable(),source_id:z.enum(['jackson-assessor-stable','clay-parcels']),observed_at:z.iso.datetime({offset:true}),source_url:z.url()}).strict();
export async function importGeography(file:string){return researchDB().$transaction(async tx=>{
 await tx.$executeRaw`SELECT pg_advisory_xact_lock(817635)`;
 await tx.$executeRawUnsafe('CREATE TEMP TABLE geo_incoming (LIKE intelligence.property_geography INCLUDING DEFAULTS) ON COMMIT DROP');let batch:z.infer<typeof row>[]=[];let count=0;
 const flush=async()=>{if(!batch.length)return;await tx.$executeRaw`INSERT INTO geo_incoming SELECT * FROM jsonb_to_recordset(${JSON.stringify(batch)}::jsonb) AS r(property_id text,city text,postal_code text,source_id text,observed_at timestamptz,source_url text)`;count+=batch.length;batch=[];};
 for await(const line of createInterface({input:createReadStream(file),crlfDelay:Infinity})){if(!line.trim())continue;batch.push(row.parse(JSON.parse(line)));if(batch.length===2000)await flush();}await flush();if(!count)throw Error('Empty geography snapshot');
 // Conflicting source rows are withheld; never guess city/ZIP from a mailing address.
 await tx.$executeRawUnsafe(`DELETE FROM intelligence.property_geography WHERE source_id IN('jackson-assessor-stable','clay-parcels')`);
 const saved=await tx.$executeRawUnsafe(`INSERT INTO intelligence.property_geography SELECT property_id,min(city),min(postal_code),min(source_id),max(observed_at),min(source_url) FROM geo_incoming GROUP BY property_id HAVING count(DISTINCT city)<=1 AND count(DISTINCT postal_code)<=1`);
 await tx.$executeRaw`INSERT INTO intelligence.local_sync(id,checked_at,receipt) VALUES('property-geography',now(),${JSON.stringify({rows:count,saved})}::jsonb) ON CONFLICT(id) DO UPDATE SET checked_at=excluded.checked_at,receipt=excluded.receipt`;
 return {rows:count,saved};
},{timeout:600000});}
