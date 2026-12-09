import assert from "node:assert/strict";
import { prisma } from "../lib/prisma";
import { tickLtx25Jobs } from "../lib/generate-ltx25-worker";
import { LTX25_HEARTBEAT } from "../lib/generate-ltx25";

async function main() {
  if (!process.env.DATABASE_URL?.includes("tolley_generate_test")) throw new Error("Isolated test database required");
  process.env.GENERATE_LTX25_ENABLED = "1";
  const prefix = `ltxtest${Date.now()}`;
  let submits = 0, complete = false, storeFails = false, ambiguous = false, active = true;
  const deps: Parameters<typeof tickLtx25Jobs>[0] = {
    ready: async () => true, releaseIdleCache: async () => {}, capacity: async () => true, queueBusy: async () => false, prepare: async () => {}, sync: async () => {},
    readResult: async () => { if (!complete) throw new Error("pending"); return { done: true }; },
    active: async () => active,
    store: async id => { if (storeFails) throw new Error("storage offline"); return `spark:generate-jobs/${id}/0.mp4`; },
    submit: async () => { submits++; if (ambiguous) throw new Error("response lost"); },
  };
  const make = async (suffix: string) => prisma.generateJob.create({ data: { id: prefix + suffix,
    recipe: "spark-ltx25-t2v", backend: "spark", status: "queued", createdBy: "test", cardJson: { prompt: "boat" } } });
  try {
    const a = await make("a"), b = await make("b");
    await tickLtx25Jobs(deps); await tickLtx25Jobs(deps);
    assert.equal(submits, 1, "only one render is admitted");
    complete = true; storeFails = true;
    await assert.rejects(tickLtx25Jobs(deps), /storage offline/);
    assert.equal((await prisma.generateJob.findUniqueOrThrow({ where: { id: a.id } })).status, "running");
    assert.equal(submits, 1, "collection failure never resubmits");
    storeFails = false; await tickLtx25Jobs(deps); await tickLtx25Jobs(deps);
    assert.equal((await prisma.generateJob.findUniqueOrThrow({ where: { id: b.id } })).status, "done");
    complete = false; ambiguous = true;
    const c = await make("c");
    await assert.rejects(tickLtx25Jobs(deps), /response lost/);
    await tickLtx25Jobs(deps);
    assert.equal(submits, 3, "uncertain submission is retained while active");
    active = false; await tickLtx25Jobs(deps);
    assert.equal((await prisma.generateJob.findUniqueOrThrow({ where: { id: c.id } })).status, "failed");
    assert.equal(submits, 3, "missing receipt stops for review");
    await make("d"); await tickLtx25Jobs({ ...deps, queueBusy: async () => true });
    assert.equal(submits, 3, "ComfyUI work blocks LTX admission");
    await tickLtx25Jobs({ ...deps, capacity: async () => false });
    assert.equal(submits, 3, "memory pressure blocks LTX admission");
    console.log("LTX lifecycle tests passed");
  } finally {
    await prisma.generateJob.deleteMany({ where: { OR: [{ id: { startsWith: prefix } }, { id: LTX25_HEARTBEAT }] } });
    await prisma.$disconnect();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
