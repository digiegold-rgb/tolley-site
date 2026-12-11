import { ltxSceneCard } from "@/lib/generate-ltx25-presets";
import { LTX25_MODEL, ltx25Validation } from "@/lib/generate-ltx25";
import { ltx25Ready } from "@/lib/generate-ltx25-ready";
import { NextRequest, NextResponse } from "next/server";
import { requireGenerateAdmin } from "@/lib/generate-auth";
import { withLongformLock } from "@/lib/generate-longform-lock";
import { activeLongformRun, readLongformRun, longformWorkerHealthy } from "@/lib/generate-longform-run-store";
import { LONGFORM_RUN_RECIPE, runId, remainingRenderEstimate, isRunActive } from "@/lib/generate-longform-run-state";
import { generateLongformBeat, stitchLongform } from "@/lib/generate-longform-actions";
import { serializeJob } from "@/lib/generate-job-store";
import { falPublicLongformStatus } from "@/lib/generate-motion";
import { reconcileSceneEdits, applyLongformSettings, canStitchLongform, emptyLongformQueue, estimateLongform, estimateLongformQueue,
  nextGeneratableLongformBeat, parseLongformQueue, patchLongformBeat,
  setLongformBeatStatus, type BeatStatus, type LongformQueue } from "@/lib/generate-longform";
import { reconcileLongformParent } from "@/lib/generate-longform-advance";
import { latestLongformJob, loadLongformJob, saveLongformQueue } from "@/lib/generate-longform-store";
import { prisma } from "@/lib/prisma";
import { parseScenePlan, queueFromScenePlan, queueFromManualScenePlan } from "@/lib/generate-scene-plan";
import { isAllowedMotionStillUrl } from "@/lib/generate-motion-card";
import { sparkVideoWorkerHealthy } from "@/lib/generate-longform-run-store";
import { modalVideoStatus } from "@/lib/generate-modal-video";
import { modalVideoValidation, sparkVideoValidation, videoProviderLabel } from "@/lib/generate-video-provider";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

function jsonError(error: string, status: number, extra?: Record<string, unknown>) {
  return NextResponse.json({ error, ...extra }, { status });
}

function publicEstimate(queue: LongformQueue) {
  return estimateLongformQueue(queue);
}

/**
 * GET /api/generate/longform — latest Motion 2 queue for this HQ user.
 */
export async function GET(req: NextRequest) {
  const gate = await requireGenerateAdmin();
  if (!gate.ok) return gate.response;

  const id =
    req.nextUrl.searchParams.get("id")?.trim() ||
    req.nextUrl.searchParams.get("queue")?.trim() ||
    req.nextUrl.searchParams.get("queue_id")?.trim() ||
    "";
  // Explicit id only when restoring. No id = latest among this operator + aliases.
  const loaded = id ? await loadLongformJob(id) : await latestLongformJob(gate.createdBy);
  if (!loaded) {
    const queue = emptyLongformQueue();
    return NextResponse.json({
      queue,
      job: null,
      children: [],
      estimate: publicEstimate(queue),
      fal: falPublicLongformStatus(),
      run: null,
      workerOnline: await longformWorkerHealthy(),
    });
  }
  const reconciled = await reconcileLongformParent(loaded);
  const parent = (await loadLongformJob(reconciled.row.id)) || loaded;
  const childIds = parent.queue.beats.map((b) => b.job_id).filter(Boolean);
  const children = childIds.length
    ? (await prisma.generateJob.findMany({ where: { id: { in: childIds } } })).map(serializeJob)
    : [];
  return NextResponse.json({
    queue: parent.queue,
    job: serializeJob(parent.row),
    children,
    estimate: publicEstimate(parent.queue),
    fal: falPublicLongformStatus(),
    run: await readLongformRun(parent.row.id),
    workerOnline: await longformWorkerHealthy(),
  });
}

/**
 * POST /api/generate/longform
 *
 * Actions (never auto-stitch on generate; sequential only — last-frame chain):
 *   save | plan | estimate | generate | generate-next | approve | reject | reset | stitch
 */
export async function POST(req: NextRequest) {
  const gate = await requireGenerateAdmin();
  if (!gate.ok) return gate.response;

  const origin = req.headers.get("origin");
  if (origin) {
    const url = new URL(req.url);
    const host = req.headers.get("host") || url.host;
    const protocol = req.headers.get("x-forwarded-proto") || url.protocol.replace(":", "");
    if (origin !== `${protocol}://${host}`) return jsonError("Cross-origin request denied", 403);
  }

  let body: {
    action?: unknown;
    queueId?: unknown;
    queue?: unknown;
    beatId?: unknown;
    patch?: unknown;
    targetSeconds?: unknown;
    beatSeconds?: unknown;
    sourceImageUrl?: unknown;
    script?: unknown;
    fallbackPrompt?: unknown;
    aspect?: unknown;
    endImageUrl?: unknown;
    title?: unknown;
    ripple?: unknown;
    dryRun?: unknown;
    retry?: unknown;
    confirmSpend?: unknown;
    budgetUsd?: unknown;
    scenePlan?: unknown;
    audio?: unknown;
  };
  try {
    body = await req.json();
  } catch {
    return jsonError("Invalid JSON", 400);
  }

  const action = typeof body.action === "string" ? body.action.trim() : "save";
  const queueId = typeof body.queueId === "string" ? body.queueId.trim() : "";

  return withLongformLock(queueId || `new:${gate.createdBy}`, async () => {
  const loaded = queueId ? await loadLongformJob(queueId) : await latestLongformJob(gate.createdBy);
  let queue: LongformQueue = loaded ? loaded.queue : emptyLongformQueue();
  if (!loaded && body.queue) {
    try {
      queue = parseLongformQueue(body.queue);
    } catch (err) {
      return jsonError(err instanceof Error ? err.message : "Invalid longform queue", 400);
    }
  }

  try {
    if (["start-background", "pause-background", "export-background"].includes(action)) {
      if (!loaded) return jsonError("Plan a video first.", 400);
      const existing = await readLongformRun(loaded.row.id);
      if (action === "pause-background") {
        await prisma.generateJob.updateMany({ where: { id: runId(loaded.row.id), status: { in: ["queued", "running"] } }, data: { status: "paused" } });
      } else {
        if (action === "export-background" && existing?.mode === "export" && isRunActive(existing.status)) return NextResponse.json({queue,job:serializeJob(loaded.row),run:existing,reused:true,workerOnline:true,estimate:publicEstimate(queue)});
        if (isRunActive(existing?.status)) return jsonError("This video already has a background run.", 409);
        if (!await longformWorkerHealthy()) return jsonError("Background worker is offline. No rendering has been charged.", 503);
        const exporting = action === "export-background";
        if (exporting && !canStitchLongform(queue).ok) return jsonError("Approve every clip before exporting.", 400);
        if (!exporting && !queue.beats.length) return jsonError("Plan clips first.", 400);
        if (!exporting) {
          const drafts = queue.beats.filter((beat) => beat.status === "draft");
          if (drafts.length && drafts.every((beat) => !beat.prompt.trim())) {
            const index = queue.beats.findIndex((beat) => beat.status === "draft");
            return jsonError(`Scene ${index + 1} needs an action.`, 400);
          }
        }
        const estimate = remainingRenderEstimate(queue);
        if (!exporting && (!body.confirmSpend || !Number.isFinite(Number(body.budgetUsd)) || Number(body.budgetUsd) + 0.001 < estimate)) {
          return jsonError(`Approve the estimated $${estimate.toFixed(2)} for the remaining clips.`, 402, { needs_confirm: true, budgetUsd: estimate });
        }
        if (!exporting && queue.provider === "spark") {
          if (!(queue.video_model === LTX25_MODEL ? await ltx25Ready() : await sparkVideoWorkerHealthy())) return jsonError("Spark renderer is offline. Choose another renderer or wait for Spark to reconnect.", 503);
          const drafts = queue.beats.filter(b => b.status === "draft" && b.prompt.trim());
          const invalid = drafts.map(queue.video_model === LTX25_MODEL ? (b) => ltx25Validation(ltxSceneCard(b)) : sparkVideoValidation).find(Boolean);
          if (invalid) return jsonError(invalid, 400);
          if (queue.video_model === LTX25_MODEL) for (const beat of drafts) {
            if (!await ltx25Ready({resolution:ltxSceneCard(beat).resolution,seconds:beat.seconds})) return jsonError("A selected LTX resolution/duration has not passed local validation.",400);
          }
        }
        if (!exporting && queue.provider === "modal") {
          if (!modalVideoStatus().configured) return jsonError("Modal video is not configured.", 503);
          const invalid = queue.beats.filter(b => b.status === "draft" && b.prompt.trim()).map(modalVideoValidation).find(Boolean);
          if (invalid) return jsonError(invalid, 400);
        }
        const state = { queue_id: loaded.row.id, provider: queue.provider, mode: exporting ? "export" : "render", budget_usd: exporting ? 0 : estimate, reserved_usd: 0, attempted_beats: [] };
        await prisma.generateJob.upsert({ where: { id: runId(loaded.row.id) },
          create: { id: runId(loaded.row.id), recipe: LONGFORM_RUN_RECIPE, status: "queued", backend: "spark", createdBy: gate.createdBy, cardJson: state },
          update: { status: "queued", cardJson: state, error: null, completedAt: null } });
      }
      return NextResponse.json({ queue, job: serializeJob(loaded.row), run: await readLongformRun(loaded.row.id), workerOnline: true, estimate: publicEstimate(queue) });
    }
    if (loaded && action !== "estimate" && await activeLongformRun(loaded.row.id)) return jsonError("Pause the background run before editing this video.", 409);
    if (action === "estimate") {
      const estimate = estimateLongform({
        targetSeconds: body.targetSeconds ?? queue.target_seconds,
        beatSeconds: body.beatSeconds ?? queue.beat_seconds,
        script: typeof body.script === "string" ? body.script : queue.script,
      });
      return NextResponse.json({
        queue,
        job: loaded ? serializeJob(loaded.row) : null,
        estimate,
        fal: falPublicLongformStatus(),
        dryRun: true,
      });
    }

    if (action === "plan-scenes") {
      const settings = body.queue ? parseLongformQueue(body.queue) : queue;
      if (!isAllowedMotionStillUrl(settings.source_image_url)) return jsonError("Choose a starting image before planning scenes.", 400);
      const plan = parseScenePlan(body.scenePlan, settings.target_seconds);
      if (settings.provider !== "fal" && settings.video_model !== LTX25_MODEL && plan.scenes.some(scene => scene.seconds !== 5)) return jsonError(`${videoProviderLabel(settings.provider)} scenes must be 5 seconds.`, 400);
      queue = queueFromScenePlan(settings, plan, settings.provider !== "fal" && settings.video_model !== LTX25_MODEL ? false : body.audio === true);
    } else if (action === "save") {
      if (body.queue) queue = reconcileSceneEdits(queue, applyLongformSettings(queue, parseLongformQueue(body.queue)));
    } else if (action === "plan") {
      const settings = body.queue ? parseLongformQueue(body.queue) : queue;
      const source = typeof body.sourceImageUrl === "string" ? body.sourceImageUrl : settings.source_image_url;
      if (!isAllowedMotionStillUrl(source)) return jsonError("Choose a starting image before building the scene plan.", 400);
      queue = queueFromManualScenePlan(parseLongformQueue({
        ...settings,
        source_image_url: source,
        script: typeof body.script === "string" ? body.script : settings.script,
        beat_seconds: body.beatSeconds ?? settings.beat_seconds,
        aspect: typeof body.aspect === "string" ? body.aspect : settings.aspect,
        end_image_url: typeof body.endImageUrl === "string" ? body.endImageUrl : settings.end_image_url,
        title: typeof body.title === "string" ? body.title : settings.title,
      }));
    } else if (action === "patch") {
      const patch = (body.patch && typeof body.patch === "object" ? body.patch : {}) as Record<
        string,
        unknown
      >;
      queue = patchLongformBeat(queue, String(body.beatId || ""), patch);
    } else if (action === "generate" || action === "generate-next" || action === "run-remaining") {
      // Prefer the persisted queue so a stale client draft cannot spawn a
      // second fal job while a child is already running.
      if (loaded) queue = loaded.queue;
      else if (body.queue) {
        try {
          queue = parseLongformQueue(body.queue);
        } catch (err) {
          return jsonError(err instanceof Error ? err.message : "Invalid longform queue", 400);
        }
      }
      let beatId = String(body.beatId || "");
      if ((action === "generate-next" || action === "run-remaining") && !beatId) {
        const generating = queue.beats.find((b) => b.status === "generating");
        if (generating) beatId = generating.id;
        else {
          const next = nextGeneratableLongformBeat(queue);
          if (!next) {
            const hold = queue.beats.find((b) => b.status === "rejected" && b.error.trim());
            return jsonError(
              hold
                ? "Dismiss or retry the failed beat first"
                : "No remaining beat is ready to generate",
              400,
            );
          }
          beatId = next.id;
        }
      }
      return await generateLongformBeat(gate.createdBy, queue, loaded?.row.id, beatId, {
        ripple: body.ripple === true,
        dryRun: body.dryRun === true,
        retry: body.retry === true,
        confirmSpend: body.confirmSpend === true,
      });
    } else if (action === "approve" || action === "reject" || action === "reset") {
      const status: BeatStatus = action === "approve" ? "approved" : action === "reject" ? "rejected" : "draft";
      queue = setLongformBeatStatus(queue, String(body.beatId || ""), status);
    } else if (action === "stitch") {
      return await stitchLongform(gate.createdBy, queue, loaded?.row.id);
    } else {
      return jsonError(`Unknown longform action: ${action}`, 400);
    }
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : "Longform update failed", 400);
  }

  const preservePrevious = ["plan", "plan-scenes"].includes(action) && Boolean(loaded && (loaded.queue.stitch_job_id || loaded.queue.beats.some(beat => beat.job_id)));
  const previousId = preservePrevious ? loaded?.row.id : loaded?.queue.previous_project_id;
  if (previousId) queue = { ...queue, previous_project_id: previousId };
  const saved = await saveLongformQueue({ createdBy: gate.createdBy, queue, id: preservePrevious ? undefined : loaded?.row.id });
  return NextResponse.json({
    queue: saved.queue,
    previousProjectId: preservePrevious ? loaded?.row.id : undefined,
    job: serializeJob(saved.row),
    estimate: publicEstimate(saved.queue),
    fal: falPublicLongformStatus(),
  });
  }).catch(err => jsonError(err instanceof Error ? err.message : "Video is busy", 409));
}
