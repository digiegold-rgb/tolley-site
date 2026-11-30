import { tickLongformRuns } from "../../lib/generate-longform-runner";
import { prisma } from "../../lib/prisma";

async function main() {
  try {
    console.log(JSON.stringify({ at: new Date().toISOString(), ...await tickLongformRuns() }));
  } finally {
    await prisma.$disconnect();
  }
}
main().catch(err => { console.error(err); process.exitCode = 1; });
