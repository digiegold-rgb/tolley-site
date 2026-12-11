import {readFile} from 'node:fs/promises';
import {z} from 'zod';
import {researchDB} from '../../lib/property-intelligence/db';
const schema=z.object({checkedAt:z.iso.datetime(),propertyIds:z.array(z.string().regex(/^\d{5}:.{1,300}$/)).max(100000),review:z.number().int().min(0),replicaRows:z.number().int().min(1),inventoryRevision:z.string().max(200).optional()}).strict();
export async function syncExclusions(file:string){
 const input=schema.parse(JSON.parse(await readFile(file,'utf8'))),db=researchDB();
 if(Date.parse(input.checkedAt)>Date.now()+60000||Date.now()-Date.parse(input.checkedAt)>86400000)throw Error('A completed replica less than one day old is required');
 return db.$transaction(async tx=>{
  const [previous]=await tx.$queryRaw<{checked_at:Date;inventory_revision:string|null}[]>`SELECT checked_at,receipt->>'inventoryRevision' AS inventory_revision FROM intelligence.local_sync WHERE id='mls-exclusions' FOR UPDATE`;
  if(previous&&(+previous.checked_at>Date.parse(input.checkedAt)||(+previous.checked_at===Date.parse(input.checkedAt)&&(previous.inventory_revision||'')===(input.inventoryRevision||''))))return {unchanged:true};
  // Removed matches become unknown, never a recorded sale or verified off-market fact.
  await tx.$executeRaw`INSERT INTO intelligence.dirty(property_id) SELECT property_id FROM intelligence.listing_exclusion WHERE NOT(property_id=ANY(${input.propertyIds}::text[])) ON CONFLICT DO NOTHING`;
  await tx.$executeRaw`INSERT INTO intelligence.dirty(property_id) SELECT unnest(${input.propertyIds}::text[]) ON CONFLICT DO NOTHING`;
  await tx.$executeRaw`DELETE FROM intelligence.listing_exclusion`;
  await tx.$executeRaw`INSERT INTO intelligence.listing_exclusion(property_id,checked_at) SELECT DISTINCT unnest(${input.propertyIds}::text[]),${input.checkedAt}::timestamptz`;
  await tx.$executeRaw`INSERT INTO intelligence.local_sync(id,checked_at,receipt) VALUES('mls-exclusions',${input.checkedAt}::timestamptz,${JSON.stringify({matched:input.propertyIds.length,review:input.review,replicaRows:input.replicaRows,inventoryRevision:input.inventoryRevision||''})}::jsonb) ON CONFLICT(id) DO UPDATE SET checked_at=excluded.checked_at,receipt=excluded.receipt`;
  return {matched:input.propertyIds.length,review:input.review,checkedAt:input.checkedAt};
 },{timeout:60000});
}
