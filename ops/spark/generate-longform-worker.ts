import { tickLtx25Jobs } from "../../lib/generate-ltx25-worker";
import { tickLongformRuns } from "../../lib/generate-longform-runner";
import { tickSparkVideoJobs } from "../../lib/generate-spark-video";
import { prisma } from "../../lib/prisma";

async function main() {
  try {
    try { await tickLtx25Jobs(); } catch (error) { console.warn("LTX deferred", error instanceof Error ? error.message : String(error)); }
    try { await tickSparkVideoJobs(); } catch (error) { console.warn("local video deferred", error instanceof Error ? error.message : String(error)); }
    console.log(JSON.stringify({ at: new Date().toISOString(), ...await tickLongformRuns() }));
  } finally {
    await prisma.$disconnect();
  }
}
main().catch(err => { console.error(err); process.exitCode = 1; });
