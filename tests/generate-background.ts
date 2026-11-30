import assert from "node:assert/strict";
import { NextResponse } from "next/server";
import { prisma } from "../lib/prisma";
import { planLongformQueue, markLongformBeatGenerating, markLongformBeatFromChildJob, applyLastFrameToNext } from "../lib/generate-longform";
import { saveLongformQueue, loadLongformJob } from "../lib/generate-longform-store";
import { tickLongformRuns } from "../lib/generate-longform-runner";
import { LONGFORM_RUN_RECIPE, runId, type LongformRunState } from "../lib/generate-longform-run-state";

async function main() {
  if (!process.env.DATABASE_URL?.includes("tolley_generate_test")) throw new Error("Isolated generate test database required");
  await prisma.generateJob.deleteMany();
  const parent = await saveLongformQueue({ createdBy: "test", queue: planLongformQueue({ targetSeconds: 45, beatSeconds: 15, sourceImageUrl: "https://example.com/test.png", script: "A slow camera pan across a garden." }) });
  const state: LongformRunState = { queue_id: parent.row.id, mode: "render", budget_usd: 4.5, reserved_usd: 0, attempted_beats: [] };
  await prisma.generateJob.create({ data: { id: runId(parent.row.id), createdBy: "test", recipe: LONGFORM_RUN_RECIPE, status: "queued", cardJson: state } });
  let submissions = 0;
  const dependencies: Parameters<typeof tickLongformRuns>[0] = {
    generateLongformBeat: async (actor, queue, queueId, beatId) => {
      const run = await prisma.generateJob.findUniqueOrThrow({ where: { id: runId(queueId!) } });
      assert.ok((run.cardJson as unknown as LongformRunState).attempted_beats.includes(beatId), "reservation must commit before submission");
      submissions++;
      const beat = queue.beats.find(b => b.id === beatId)!;
      if (submissions > 1) assert.match(beat.source_image_url, /frame/);
      const child = await prisma.generateJob.create({ data: { status: "running", recipe: "fal-wan-i2v", modalCallId: `fake-${submissions}`, createdBy: actor, cardJson: { queue_id: queueId, beat_id: beatId, longform: true } } });
      await saveLongformQueue({ id: queueId, createdBy: actor, queue: markLongformBeatGenerating(queue, beatId, child.id) });
      await new Promise(resolve => setTimeout(resolve, 25));
      return NextResponse.json({ child: { id: child.id } });
    },
    pollFalMotion: async () => ({ done: true, videoUrl: "https://example.com/clip.mp4" }),
    persistMotionVideo: async id => `spark:generate-jobs/${id}/0.mp4`,
    syncLongformFromChild: async child => {
      const current = (await loadLongformJob(parent.row.id))!;
      const updated = markLongformBeatFromChildJob(current.queue, child.id, child);
      const index = updated.beats.findIndex(b => b.job_id === child.id);
      await saveLongformQueue({ id: parent.row.id, createdBy: "test", queue: applyLastFrameToNext(updated, index, `https://example.com/frame-${index}.png`) });
    },
  };
  await Promise.all([tickLongformRuns(dependencies), tickLongformRuns(dependencies)]);
  assert.equal(submissions, 1, "concurrent workers must not double-submit");
  await prisma.generateJob.update({ where: { id: runId(parent.row.id) }, data: { status: "paused" } });
  await tickLongformRuns(dependencies);
  assert.equal(submissions, 1, "paused queue cannot submit");
  await prisma.generateJob.update({ where: { id: runId(parent.row.id) }, data: { status: "queued" } });
  for (let i = 0; i < 3; i++) await tickLongformRuns(dependencies);
  assert.equal(submissions, 3);
  const review = await prisma.generateJob.findUniqueOrThrow({ where: { id: runId(parent.row.id) } });
  assert.equal(review.status, "review");
  assert.equal((review.cardJson as unknown as LongformRunState).reserved_usd, 4.5);
  assert.equal((await loadLongformJob(parent.row.id))!.queue.beats.filter(b => b.status === "ready").length, 3);

  // A provider may have accepted a request before its response was lost.
  const another = await saveLongformQueue({ createdBy: "test", queue: planLongformQueue({ targetSeconds: 15, sourceImageUrl: "https://example.com/test.png", script: "Garden" }) });
  await prisma.generateJob.create({ data: { id: runId(another.row.id), createdBy: "test", recipe: LONGFORM_RUN_RECIPE, status: "queued", cardJson: { ...state, queue_id: another.row.id } } });
  let ambiguous = 0;
  const failure = { ...dependencies, generateLongformBeat: async () => { ambiguous++; throw new Error("connection lost after submission"); } };
  await tickLongformRuns(failure);
  await tickLongformRuns(failure);
  assert.equal(ambiguous, 1, "an ambiguous paid request must not be retried automatically");
  assert.equal((await prisma.generateJob.findUniqueOrThrow({ where: { id: runId(another.row.id) } })).status, "failed");
  console.log("PASS: background continuity, concurrent claims, pause/resume, budget reservation, review gate, and ambiguous failure hold");
}
main().finally(() => prisma.$disconnect()).catch(err => { console.error(err); process.exitCode = 1; });
