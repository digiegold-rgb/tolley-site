import { stitchLongformFiles } from "./generate-file-export";
import { ltxSceneCard } from "./generate-ltx25-presets";
import { LTX25_ADDON_WORKER_ERROR, LTX25_MODEL, LTX25_MODEL_REVISION, LTX25_RECIPES, ltx25Validation, ltxAddonMode, ltxRenderOptionsForScene, isLtx25Recipe } from "./generate-ltx25";
import { ltx25Capabilities, ltx25Ready } from "./generate-ltx25-ready";
import { createHash } from "node:crypto";
import { formatFalError } from "./fal";
import { NextResponse } from "next/server";
import { isBlockedStudioRequest } from "./generate-director";
import { concatMp4sCopy } from "./generate-ffmpeg";
import { serializeJob } from "./generate-job-store";
import { readableToBuffer } from "./generate-media";
import { isFalConfigured, spawnFalWan30Motion, spawnInputForLongformCard } from "./generate-motion";
import { parseGenerateMotionCard } from "./generate-motion-card";
import { fetchStoredJobImage, persistJobMp4s } from "./generate-output-persist";
import { STITCH_RECIPE, approvedLongformJobIds, canGenerateLongformBeat, canStitchLongform,
  ensureBeatSourceFromPrev, estimateLongformQueue, isInFlightJobStatus, longformAlreadyRunningReason,
  longformParentJobStatus, markLongformBeatGenerating, motionCardFromLongformBeat, patchLongformBeat,
  remainingLongformSpend, type LongformQueue } from "./generate-longform";
import { cardBeatId, saveLongformQueue } from "./generate-longform-store";
import { spawnModalMotion, modalVideoStatus } from "./generate-modal-video";
import { modalVideoValidation, MODAL_VIDEO_RECIPE, SPARK_VIDEO_RECIPE, sparkVideoValidation } from "./generate-video-provider";
import { prisma } from "./prisma";
import { sparkVideoWorkerHealthy } from "./generate-longform-run-store";

function jsonError(error: string, status: number, extra?: Record<string, unknown>) {
  return NextResponse.json({ error, ...extra }, { status });
}
function publicEstimate(queue: LongformQueue) { return estimateLongformQueue(queue); }

async function existingInFlightChild(
  createdBy: string,
  queue: LongformQueue,
  queueJobId: string | undefined,
  beatId: string,
) {
  const beat = queue.beats.find((b) => b.id === beatId);
  if (beat?.job_id) {
    const child = await prisma.generateJob.findUnique({ where: { id: beat.job_id } });
    if (child && isInFlightJobStatus(child.status)) return child;
  }
  if (!queueJobId) return null;
  const recent = await prisma.generateJob.findMany({
    where: {
      createdBy,
      status: { in: ["queued", "running"] },
      recipe: { in: ["fal-wan-i2v", "fal-wan-flf2v", MODAL_VIDEO_RECIPE, SPARK_VIDEO_RECIPE, ...LTX25_RECIPES] },
    },
    orderBy: { updatedAt: "desc" },
    take: 20,
  });
  return (
    recent.find((row) => {
      const rec =
        row.cardJson && typeof row.cardJson === "object" && !Array.isArray(row.cardJson)
          ? (row.cardJson as Record<string, unknown>)
          : {};
      return rec.queue_id === queueJobId && rec.beat_id === beatId;
    }) || null
  );
}

export async function generateLongformBeat(
  createdBy: string,
  queue: LongformQueue,
  queueJobId: string | undefined,
  beatId: string,
  opts: { ripple: boolean; dryRun: boolean; retry: boolean; confirmSpend?: boolean },
) {
  queue = ensureBeatSourceFromPrev(queue, beatId);
  const liveChild =
    (await existingInFlightChild(createdBy, queue, queueJobId, beatId)) ||
    (await (async () => {
      const other = queue.beats.find((b) => b.id !== beatId && b.status === "generating" && b.job_id);
      if (!other?.job_id) return null;
      const row = await prisma.generateJob.findUnique({ where: { id: other.job_id } });
      return row && isInFlightJobStatus(row.status) ? row : null;
    })());
  if (liveChild) {
    const bindId =
      cardBeatId(liveChild.cardJson) ||
      queue.beats.find((b) => b.job_id === liveChild.id)?.id ||
      beatId;
    const generating = markLongformBeatGenerating(queue, bindId, liveChild.id);
    const saved = await saveLongformQueue({ createdBy, queue: generating, id: queueJobId });
    return NextResponse.json({
      already_running: true,
      note: longformAlreadyRunningReason(generating, bindId, liveChild) || "Beat is already generating",
      kind: "longform",
      queue: saved.queue,
      job: serializeJob(saved.row),
      child: serializeJob(liveChild),
      estimate: publicEstimate(saved.queue),
    });
  }
  const ready = canGenerateLongformBeat(queue, beatId, null, { retry: opts.retry });
  if (!ready.ok || !ready.beat) return jsonError(ready.reason || "Cannot generate this beat", 400);
  const beat = ready.beat;
  const useModal = queue.provider === "modal";
  const useSpark = queue.provider === "spark";
  const useLtx = useSpark && queue.video_model === LTX25_MODEL;
  const ltxExtras = useLtx ? ltxRenderOptionsForScene(beat, queue.ltx_addons, ready.index ?? 0) : null;
  if (useSpark) {
    const invalid = useLtx ? ltx25Validation(ltxSceneCard(beat)) : sparkVideoValidation(beat);
    if (invalid) return jsonError(invalid, 400);
    if (!opts.dryRun && !(useLtx ? await ltx25Ready({resolution:ltxSceneCard(beat).resolution,seconds:beat.seconds}) : await sparkVideoWorkerHealthy())) return jsonError("Spark renderer is offline. Choose another renderer or wait for Spark to reconnect.", 503);
    if (useLtx && !opts.dryRun && ltxAddonMode(queue.ltx_addons) !== "off" && !(await ltx25Capabilities()).addons) return jsonError(LTX25_ADDON_WORKER_ERROR, 503);
  }
  if (useModal) {
    const invalid = modalVideoValidation(beat);
    if (invalid) return jsonError(invalid, 400);
    if (!opts.dryRun && !modalVideoStatus().configured) return jsonError("Modal video is not configured.", 503);
  }

  // Scan the motion prompt only. The default negative lists "child" / "minor"
  // as tokens to avoid — concatenating it falsely refused every Motion 2 spawn
  // with HTTP 200 `{ refused: true }` and no child job.
  const safety = isBlockedStudioRequest(beat.prompt);
  if (safety.blocked) {
    return jsonError(safety.reason || "Request refused", 400, {
      refused: true,
      reply: safety.reason,
      queue,
      kind: "longform",
      estimate: publicEstimate(queue),
    });
  }

  let parsed;
  try {
    parsed = motionCardFromLongformBeat(beat);
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : "Beat needs a source still", 400);
  }

  const estimate = publicEstimate(queue);
  const spend = remainingLongformSpend(queue);
  if (!opts.dryRun && spend.needs_confirm && !opts.confirmSpend) {
    return jsonError(spend.message, 402, {
      needs_confirm: true,
      estimate,
      spend,
      queue,
      kind: "longform",
    });
  }
  if (opts.dryRun) {
    const saved = await saveLongformQueue({ createdBy, queue, id: queueJobId });
    return NextResponse.json({
      dryRun: true,
      kind: "longform",
      queue: saved.queue,
      job: serializeJob(saved.row),
      estimate,
      ...(useSpark ? { spark_input: { model: useLtx ? LTX25_MODEL : "Wan 2.2 LightX2V", seconds: 5, resolution: "720p", audio: useLtx && beat.audio, ...(useLtx ? { addons: ltxAddonMode(queue.ltx_addons), ...ltxExtras } : {}) } } : useModal ? { modal_input: { model: "Wan 2.2", seconds: 5, resolution: "720p", audio: false } } : { fal_input: spawnInputForLongformCard(parsed).input }),
      note: estimate.note,
    });
  }

  const saved = await saveLongformQueue({ createdBy, queue, id: queueJobId });
  const storedCard = {
    ...parsed,
    queue_id: saved.row.id,
    beat_id: beat.id,
    longform: true,
    kind: "longform",
    ripple: opts.ripple,
    slow_mo: beat.slow_mo,
    provider: queue.provider,
    model: useLtx ? LTX25_MODEL : "wan",
    ...(useLtx ? { model_revision: LTX25_MODEL_REVISION, resolution:ltxSceneCard(beat).resolution, addons: ltxAddonMode(queue.ltx_addons), ...ltxExtras } : {}),
  };
  const child = await prisma.generateJob.create({
    data: {
      status: "queued",
      backend: useSpark ? "spark" : useModal ? "modal" : "fal",
      kind: "longform",
      recipe: useLtx ? "spark-ltx25-i2v" : useSpark ? SPARK_VIDEO_RECIPE : useModal ? MODAL_VIDEO_RECIPE : parsed.end_image_url ? "fal-wan-flf2v" : "fal-wan-i2v",
      cardJson: storedCard,
      createdBy,
    },
  });

  const generating = useLtx
    ? patchLongformBeat(markLongformBeatGenerating(saved.queue, beat.id, child.id), beat.id, {
        ltx_addons: ltxAddonMode(queue.ltx_addons),
        ...(ltxExtras?.lora_strength !== undefined ? { ltx_lora_strength: ltxExtras.lora_strength } : {}),
        ...(ltxExtras?.image_strength !== undefined ? { ltx_image_strength: ltxExtras.image_strength } : {}),
        ...(ltxExtras ? { ltx_smooth_motion: ltxExtras.smooth_motion } : {}),
      })
    : markLongformBeatGenerating(saved.queue, beat.id, child.id);
  await prisma.generateJob.update({
    where: { id: saved.row.id },
    data: {
      cardJson: generating,
      status: longformParentJobStatus(generating),
      startedAt: saved.row.startedAt || new Date(),
    },
  });

  if (useSpark) {
    return NextResponse.json({ queue: generating, job: serializeJob(saved.row), child: serializeJob(child), started: true, kind: "longform", estimate });
  }

  if (!useModal && !isFalConfigured()) {
    await prisma.generateJob.update({
      where: { id: child.id },
      data: {
        status: "failed",
        error: "fal.ai is not configured. Set FAL_KEY.",
        completedAt: new Date(),
      },
    });
    const failedQ = patchLongformBeat(generating, beat.id, {
      status: "rejected",
      error: "fal.ai is not configured. Set FAL_KEY.",
    });
    await prisma.generateJob.update({
      where: { id: saved.row.id },
      data: { cardJson: failedQ, status: longformParentJobStatus(failedQ) },
    });
    return jsonError("fal.ai is not configured. Set FAL_KEY on Vercel.", 503, {
      queue: failedQ,
      job: serializeJob(saved.row),
      estimate,
    });
  }

  try {
    const spawned = useModal ? await spawnModalMotion(parsed, child.id) : await spawnFalWan30Motion(parseGenerateMotionCard(parsed));
    await prisma.generateJob.update({
      where: { id: child.id },
      data: {
        status: "running",
        recipe: spawned.recipe,
        modalCallId: spawned.callId,
        startedAt: new Date(),
        cardJson: { ...storedCard, ...("falModelId" in spawned ? { fal_model: String(spawned.falModelId) } : { modal_model: "wan22-h100" }) },
      },
    });
    const parent = await prisma.generateJob.findUnique({ where: { id: saved.row.id } });
    return NextResponse.json({
      queue: generating,
      job: parent ? serializeJob(parent) : serializeJob(saved.row),
      child: serializeJob({
        ...child,
        status: "running",
        recipe: spawned.recipe,
        modalCallId: spawned.callId,
        startedAt: new Date(),
      }),
      started: true,
      kind: "longform",
      estimate,
    });
  } catch (err) {
    const messageText = formatFalError(err);
    await prisma.generateJob.update({
      where: { id: child.id },
      data: { status: "failed", error: messageText.slice(0, 2000), completedAt: new Date() },
    });
    const failedQ = patchLongformBeat(generating, beat.id, {
      status: "rejected",
      error: messageText.slice(0, 500),
    });
    await prisma.generateJob.update({
      where: { id: saved.row.id },
      data: { cardJson: failedQ, status: longformParentJobStatus(failedQ) },
    });
    return jsonError(messageText, 502, {
      queue: failedQ,
      job: serializeJob(saved.row),
      kind: "longform",
      estimate,
    });
  }
}

export async function stitchLongform(createdBy: string, queue: LongformQueue, queueJobId: string | undefined) {
  const gate = canStitchLongform(queue);
  if (!gate.ok) return jsonError(gate.reason || "Approve every beat before stitch", 400);

  const saved = await saveLongformQueue({ createdBy, queue, id: queueJobId });
  const jobIds = approvedLongformJobIds(saved.queue);
  if (process.env.GENERATE_LOCAL_EXPORT_FILES === "1") return stitchLongformFiles(createdBy,saved,jobIds);
  if (saved.queue.beats.length>60 || saved.queue.beats.some(b=>b.ltx_resolution && b.ltx_resolution!=="720p")) return jsonError("Use background export on Spark for long or high-resolution projects.",400);
  const clips: Buffer[] = [];
  let hasLtx = false;
  for (const id of jobIds) {
    const row = await prisma.generateJob.findUnique({ where: { id } });
    if (!row || row.status !== "done" || !row.outputUrls[0]) {
      return jsonError(`Approved beat job ${id} has no clip yet`, 400);
    }
    const fetched = await fetchStoredJobImage(row.id, row.outputUrls[0]);
    hasLtx ||= isLtx25Recipe(row.recipe);
    clips.push(await readableToBuffer(fetched.body));
  }

  const hash = createHash("sha256").update(hasLtx ? "concat_copy_timebase:v1" : "concat_copy:v1").update(JSON.stringify(jobIds));
  for (const clip of clips) hash.update(clip);
  const exportKey = hash.digest("hex");
  const prior = await prisma.generateJob.findMany({where:{recipe:STITCH_RECIPE,status:"done",cardJson:{path:["queue_id"],equals:saved.row.id}},orderBy:{createdAt:"desc"},take:100});
  const reusable = prior.find(row => { const card=row.cardJson as Record<string,unknown>; return card.queue_id===saved.row.id && card.export_key===exportKey; });
  if (reusable?.outputUrls[0]) {
    try {
      const media=await fetchStoredJobImage(reusable.id,reusable.outputUrls[0]);
      if (!Buffer.isBuffer(media.body)) await media.body.cancel();
      const next={...saved.queue,stitch_job_id:reusable.id,stitch_error:""};
      await prisma.generateJob.update({where:{id:saved.row.id},data:{cardJson:next}});
      return NextResponse.json({queue:next,stitch:serializeJob(reusable),reused:true});
    } catch { /* Missing output: build a fresh export from the verified clips. */ }
  }
  const stitchRow = await prisma.generateJob.create({
    data: {
      status: "running",
      backend: "spark",
      kind: "export",
      recipe: STITCH_RECIPE,
      cardJson: {
        recipe: STITCH_RECIPE,
        queue_id: saved.row.id,
        beat_job_ids: jobIds,
        longform: true,
        stitch_mode: "concat_copy",
        export_key: exportKey,
      },
      createdBy,
      startedAt: new Date(),
    },
  });

  try {
    const out = await concatMp4sCopy(clips, process.env, { normalizeVideoTimebase: hasLtx });
    const refs = await persistJobMp4s(stitchRow.id, [out]);
    const done = await prisma.generateJob.update({
      where: { id: stitchRow.id },
      data: {
        status: "done",
        outputUrls: refs.length ? refs : [],
        completedAt: new Date(),
      },
    });
    const nextQueue = { ...saved.queue, stitch_job_id: done.id, stitch_error: "" };
    await prisma.generateJob.update({
      where: { id: saved.row.id },
      data: { cardJson: nextQueue },
    });
    const parent = await prisma.generateJob.findUnique({ where: { id: saved.row.id } });
    return NextResponse.json({
      queue: nextQueue,
      job: parent ? serializeJob(parent) : serializeJob(saved.row),
      stitch: serializeJob(done),
      started: false,
      kind: "longform",
      estimate: publicEstimate(nextQueue),
      stitch_mode: "concat_copy",
    });
  } catch (err) {
    const messageText = formatFalError(err);
    await prisma.generateJob.update({
      where: { id: stitchRow.id },
      data: { status: "failed", error: messageText.slice(0, 2000), completedAt: new Date() },
    });
    const nextQueue = { ...saved.queue, stitch_error: messageText.slice(0, 500) };
    await prisma.generateJob.update({
      where: { id: saved.row.id },
      data: { cardJson: nextQueue },
    });
    return jsonError(messageText, 502, { queue: nextQueue, kind: "longform" });
  }
}
