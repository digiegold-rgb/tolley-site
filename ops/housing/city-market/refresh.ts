import { execFileSync } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import { PrismaClient } from "@prisma/client";
import { cityMarketSchema } from "../../../lib/housing-market";

const db = new PrismaClient();
async function refresh() {
  const id = "city-market-zillow";
  const previous = await db.housingSparkHealth.findUnique({where:{id},select:{snapshot:true}});
  const parsed = cityMarketSchema.safeParse(previous?.snapshot);
  const hashes = parsed.success ? Object.fromEntries(Object.entries(parsed.data.sources).map(([k,v])=>[k,v.sha256])) : {};
  const directory = process.env.HOUSING_CITY_SOURCE_DIR || join(homedir(),".local/share/tolley-housing-market/inbox");
  const output = execFileSync("python3", [join(__dirname,"collect.py"),"--input-dir",directory,"--previous-hashes",JSON.stringify(hashes)],{
    encoding:"utf8",timeout:135000,maxBuffer:1024*1024,
  });
  const candidate: unknown = JSON.parse(output);
  if (candidate===null) { console.log("Zillow city releases unchanged."); return; }
  const snapshot = cityMarketSchema.parse(candidate);
  const observedAt = new Date(snapshot.fetchedAt);
  await db.$transaction(async tx=>{
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(342694,71100)`;
    const live = await tx.housingSparkHealth.findUnique({where:{id},select:{snapshot:true}});
    const liveSnapshot = cityMarketSchema.safeParse(live?.snapshot);
    if (liveSnapshot.success && (snapshot.periodEnd < liveSnapshot.data.periodEnd ||
        (snapshot.periodEnd === liveSnapshot.data.periodEnd && observedAt < new Date(liveSnapshot.data.fetchedAt)))) {
      throw new Error("A newer market snapshot is already present.");
    }
    const data = {snapshot, observedAt};
    await tx.housingSparkHealth.upsert({where:{id},create:{id,...data},update:data});
  },{isolationLevel:"ReadCommitted"});
  console.log(`Saved ${snapshot.cities.length} city comparisons through ${snapshot.periodEnd}.`);
}
refresh().catch(e=>{console.error(e instanceof Error ? e.message : "City refresh failed.");process.exitCode=1;}).finally(()=>db.$disconnect());
