import { isLtx25Recipe } from "./generate-ltx25";
import { collectModalMotion } from "./generate-modal-video";
import { MODAL_VIDEO_RECIPE, SPARK_VIDEO_RECIPE } from "./generate-video-provider";
import { prisma } from "./prisma";
import { loadLongformJob } from "./generate-longform-store";
import { generateLongformBeat, stitchLongform } from "./generate-longform-actions";
import { syncLongformFromChild } from "./generate-longform-advance";
import { falModelIdFromCard, persistMotionVideo, pollFalMotion } from "./generate-motion";
import { nextGeneratableLongformBeat } from "./generate-longform";
import { withLongformLock } from "./generate-longform-lock";
import { LONGFORM_RUN_RECIPE, LONGFORM_HEARTBEAT_ID, reserveBeat, type LongformRunState } from "./generate-longform-run-state";

// Runs on Spark. Each tick does one provider poll, submission, or local export.
// Persist the reservation BEFORE submitting. Ambiguous outcomes stop for review.
const productionDependencies = { generateLongformBeat, stitchLongform, pollFalMotion, collectModalMotion, persistMotionVideo, syncLongformFromChild };
export async function tickLongformRuns(overrides: Partial<typeof productionDependencies> = {}) {
  const dependencies = { ...productionDependencies, ...overrides };
  await prisma.generateJob.upsert({ where: { id: LONGFORM_HEARTBEAT_ID },
    create: { id: LONGFORM_HEARTBEAT_ID, recipe: LONGFORM_HEARTBEAT_ID, status: "done", createdBy: "system", backend: "spark", cardJson: {} },
    update: { cardJson: { checkedAt: new Date().toISOString() } } });
  // A worker crash may have happened after a paid submission. Never blindly replay it.
  await prisma.generateJob.updateMany({ where: { recipe: LONGFORM_RUN_RECIPE,
    status: { in: ["running", "pausing"] }, updatedAt: { lt: new Date(Date.now() - 10 * 60000) } },
    data: { status: "failed", error: "Worker interrupted. Review the current provider job before retrying; it may still be running." } });
  const candidates = await prisma.generateJob.findMany({ where: { recipe: LONGFORM_RUN_RECIPE, status: "queued" }, orderBy: { updatedAt: "asc" }, take: 3 });
  for (const candidate of candidates) {
    const initial = candidate.cardJson as unknown as LongformRunState;
    try {
      await withLongformLock(initial.queue_id, async () => {
        const claimed = await prisma.generateJob.updateMany({ where: { id: candidate.id, status: "queued", updatedAt: candidate.updatedAt }, data: { status: "running" } });
        if (!claimed.count) return;
        let state = initial;
        const finish = async (status: string, error: string | null = null) => {
          await prisma.generateJob.update({ where: { id: candidate.id }, data: { status, error, cardJson: state,
            ...(status === "done" || status === "review" ? { completedAt: new Date() } : {}) } });
        };
        try {
          let parent = await loadLongformJob(state.queue_id);
          if (!parent) throw new Error("Video project not found.");
          if (state.mode === "export") {
            const response = await dependencies.stitchLongform(parent.row.createdBy, parent.queue, parent.row.id);
            const result = await response.json();
            if (!response.ok || !result.stitch?.id) throw new Error(result.error || "Export did not produce a video.");
            await finish("done");
            return;
          }
          const inFlight = parent.queue.beats.find(b => b.status === "generating" && b.job_id);
          if (inFlight) {
            let child = await prisma.generateJob.findUnique({ where: { id: inFlight.job_id } });
            if (!child) throw new Error("The active clip job is missing. Review before retrying.");
            if (child.status === "running" || child.status === "queued") {
              if (child.recipe === SPARK_VIDEO_RECIPE || isLtx25Recipe(child.recipe)) { await finish("queued"); return; }
              if (!child.modalCallId) throw new Error("Submission has no provider receipt. Review before retrying.");
              const poll = child.recipe === MODAL_VIDEO_RECIPE ? await dependencies.collectModalMotion(child) : await dependencies.pollFalMotion(falModelIdFromCard(child.cardJson, child.recipe), child.modalCallId);
              if ("pending" in poll) { await finish("queued"); return; }
              if ("failed" in poll) {
                child = await prisma.generateJob.update({ where: { id: child.id }, data: { status: "failed", error: poll.error.slice(0, 1000), completedAt: new Date() } });
              } else if ("done" in poll) {
                const stored = "stored" in poll ? poll.stored : await dependencies.persistMotionVideo(child.id, poll.videoUrl, poll.contentType, { slowMo: (child.cardJson as { slow_mo?: boolean }).slow_mo === true });
                child = await prisma.generateJob.update({ where: { id: child.id }, data: { status: "done", error: null, outputUrls: [stored], completedAt: new Date() } });
              }
            }
            await dependencies.syncLongformFromChild(child);
            if (child.status === "failed") throw new Error(child.error || "Clip failed. Review it before retrying.");
            parent = await loadLongformJob(state.queue_id);
            if (!parent) throw new Error("Video project not found.");
          }
          // Repair an interrupted last-frame persistence without generating another clip.
          const missingFrame = parent.queue.beats.find(b => ["ready", "approved"].includes(b.status) && b.job_id && !b.last_frame_url);
          if (missingFrame) {
            const child = await prisma.generateJob.findUnique({ where: { id: missingFrame.job_id } });
            if (child) await dependencies.syncLongformFromChild(child);
            parent = (await loadLongformJob(state.queue_id))!;
          }
          if (parent.queue.continuity_error) throw new Error(parent.queue.continuity_error);
          if (parent.queue.beats.some(b => b.status === "rejected")) throw new Error("A clip needs review. Reset or regenerate it before continuing.");
          const next = nextGeneratableLongformBeat(parent.queue);
          if (!next) {
            const unfinished = parent.queue.beats.filter(b => b.prompt.trim() && !["ready", "approved"].includes(b.status));
            if (!unfinished.length) await finish("review");
            else throw new Error("The next clip needs a valid last frame. Review continuity before continuing.");
            return;
          }
          // Paused runs are queued only by an explicit owner start/resume.
          state = reserveBeat(state, next);
          await prisma.generateJob.update({ where: { id: candidate.id }, data: { cardJson: state } });
          const response = await dependencies.generateLongformBeat(parent.row.createdBy, parent.queue, parent.row.id, next.id,
            { ripple: false, dryRun: false, retry: false, confirmSpend: true });
          const result = await response.json();
          if (!response.ok || !result.child?.id) throw new Error(result.error || "Submission did not return a job receipt. Review before retrying.");
          await finish("queued");
        } catch (err) {
          await finish("failed", (err instanceof Error ? err.message : String(err)).slice(0, 1000));
        }
      }, initial.mode === "export" ? 1800000 : 240000);
    } catch (err) {
      // Another process holds this queue; leave it for the next scheduled tick.
      console.warn("longform tick deferred", candidate.id, err instanceof Error ? err.message : "lock unavailable");
    }
  }
  return { checked: candidates.length };
}
