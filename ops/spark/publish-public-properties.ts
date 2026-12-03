/** Publish a complete, filtered snapshot atomically. Never writes Listing/Lead. */
import { readFile } from "node:fs/promises";
import { Prisma, PrismaClient } from "@prisma/client";
import { projectPublicProperty, normalizePropertyText, isFreshPropertyFeed } from "../../lib/property-public";

const db = new PrismaClient();
async function main() {
  if (process.env.PROPERTY_PUBLISH_ENABLED !== "1") throw new Error("Property publication is not configured");
  if (process.argv[2] === "--invalidate") {
    await db.$executeRaw`UPDATE "PublicPropertyFeed" SET available=false WHERE id='heartland'`;
    console.log(JSON.stringify({available:false})); return;
  }
  const path=process.argv[2]; if(!path) throw new Error("Snapshot path required");
  const input=JSON.parse(await readFile(path,"utf8"));
  if(input.schemaVersion!==1 || !isFreshPropertyFeed(input.sourceCheckedAt) || !Array.isArray(input.properties) || input.properties.length>100000) throw new Error("Incomplete, stale or invalid snapshot");
  const records=input.properties.map(projectPublicProperty).filter(Boolean);
  if(new Set(records.map((p: {mlsId:string})=>p.mlsId)).size!==records.length) throw new Error("Duplicate MLS IDs in snapshot");
  const checkedAt=new Date(input.sourceCheckedAt);
  await db.$transaction(async tx=>{
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(612030201)`;
    const current=await tx.$queryRaw<Array<{checkedAt:Date}>>`SELECT "checkedAt" FROM "PublicPropertyFeed" WHERE id='heartland'`;
    if(current[0] && current[0].checkedAt>checkedAt) throw new Error("Refusing older snapshot");
    await tx.$executeRaw`DELETE FROM "PublicProperty"`;
    for(let i=0;i<records.length;i+=300){
      const values=records.slice(i,i+300).map((p: NonNullable<ReturnType<typeof projectPublicProperty>>)=>Prisma.sql`(${p.mlsId},${normalizePropertyText(p.address)},${normalizePropertyText(p.city)},${p.state},${p.zip},${p.status},${p.price},${p.beds},${new Date(p.sourceModifiedAt)},${JSON.stringify(p)}::jsonb)`);
      await tx.$executeRaw(Prisma.sql`INSERT INTO "PublicProperty" ("mlsId","addressSearch","citySearch",state,zip,status,price,beds,"sourceModifiedAt",payload) VALUES ${Prisma.join(values)}`);
    }
    await tx.$executeRaw`INSERT INTO "PublicPropertyFeed" (id,"checkedAt","publishedAt",available,"recordCount") VALUES ('heartland',${checkedAt},NOW(),true,${records.length}) ON CONFLICT(id) DO UPDATE SET "checkedAt"=EXCLUDED."checkedAt","publishedAt"=NOW(),available=true,"recordCount"=EXCLUDED."recordCount"`;
  },{timeout:60000,maxWait:10000});
  console.log(JSON.stringify({published:records.length,excluded:input.properties.length-records.length,checkedAt:checkedAt.toISOString()}));
}
main().catch(()=>{console.error("Public property publication failed; no partial snapshot was activated.");process.exitCode=1;}).finally(()=>db.$disconnect());
