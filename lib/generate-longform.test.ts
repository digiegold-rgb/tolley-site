import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { DEFAULT_MOTION_NEGATIVE, DEFAULT_MOTION_PROMPT } from "./generate-motion-card.ts";
import { isBlockedStudioRequest } from "./generate-director.ts";
import {
  LONGFORM_RECIPE,
  LONGFORM_TARGET_DEFAULT,
  applyLastFrameToNext,
  applyLocalLongformBeatPatch,
  applyLongformSettings,
  reconcileSceneEdits,
  beatCountForDuration,
  canGenerateLongformBeat,
  canStitchLongform,
  estimateLongform,
  estimateLongformQueue,
  remainingLongformSpend,
  applyChildJobsToLongformQueue,
  bindLongformQueueToJobs,
  failedHoldLongformBeats,
  formatLongformFalError,
  inFlightLongformBeats,
  isFalContentPolicyError,
  longformAlreadyRunningReason,
  longformGenerateClientError,
  longformNeedsNewPlan,
  longformParentJobStatus,
  longformRunningNotice,
  markLongformBeatFromChildJob,
  markLongformBeatGenerating,
  motion2GenerateLocked,
  motion2PrimaryBusy,
  nextGeneratableLongformBeat,
  parseLongformQueue,
  parseScriptLines,
  emptyLongformBeat,
  emptyLongformQueue,
  longformPlanClipSeconds,
  longformPlanTarget,
  longformSceneNeedsAction,
  longformShortPromptWarning,
  snapLongformPlanTarget,
  newLongformScene,
  planLongformQueue,
  promptsForPlan,
  rippleContinuityAfter,
  applyLongformEffectsToRemaining,
  undoLongformEffectApply,
} from "./generate-longform.ts";

const STILL = "https://blob.example/generate/lady2.png";
const FRAME = "/api/generate/jobs/child1/image?i=1";

describe("changing a planned video's source or duration", () => {
  it("replaces a failed source and discards stale continuity without rebinding old jobs", () => {
    const old = planLongformQueue({ targetSeconds: 10, beatSeconds: 5, sourceImageUrl: STILL, script: "First shot.\nSecond shot." });
    old.beats[0] = { ...old.beats[0], status: "rejected", job_id: "missing-child", error: "Spark still not found (404).", last_frame_url: FRAME };
    old.beats[1] = { ...old.beats[1], source_image_url: FRAME, last_frame_url: FRAME };
    const url = "https://example.com/new.jpg";
    const next = applyLongformSettings(old, { ...old, source_image_url: url });
    assert.equal(next.beats[0].source_image_url, url);
    assert.equal(next.beats[1].source_image_url, "");
    assert.ok(next.beats.every(b => b.status === "draft" && !b.error && !b.job_id && !b.last_frame_url));
    assert.notEqual(next.beats[0].id, old.beats[0].id);
    const bound = bindLongformQueueToJobs(next, [{ id: "missing-child", status: "failed", error: "old error", card: { beat_id: old.beats[0].id, queue_id: "parent" } }], "parent");
    assert.equal(bound.beats[0].status, "draft");
    assert.deepEqual(next.beats.map(b => b.prompt), old.beats.map(b => b.prompt));
    assert.equal(old.beats[0].status, "rejected");
  });

  it("applies the selected duration to every clip and the actual spend estimate", () => {
    const old = planLongformQueue({ targetSeconds: 60, beatSeconds: 30, sourceImageUrl: STILL, script: "First shot.\nSecond shot." });
    const defaults = applyLongformSettings(old, { ...old, beat_seconds: 5 });
    assert.equal(defaults.beats[0].seconds, 30);
    const next = reconcileSceneEdits(old, { ...defaults, beats: defaults.beats.map(b=>({...b,seconds:5})) });
    assert.deepEqual(next.beats.map(b => b.seconds), [5, 5]);
    assert.equal(estimateLongformQueue(next).remaining_usd_720p, 1);
  });

  it("leaves ordinary edits and independent source overrides intact", () => {
    const old = planLongformQueue({ targetSeconds: 10, beatSeconds: 5, sourceImageUrl: STILL, script: "First shot.\nSecond shot." });
    const edit = { ...old, title: "Edited title" };
    assert.equal(applyLongformSettings(old, edit), edit);
    old.beats[1] = { ...old.beats[1], from_prev_last: false, source_image_url: "https://example.com/custom.jpg" };
    assert.equal(applyLongformSettings(old, { ...old, source_image_url: "https://example.com/new.jpg" }).beats[1].source_image_url, "https://example.com/custom.jpg");
  });

  it("does not detach an active paid clip", () => {
    const old = planLongformQueue({ targetSeconds: 5, beatSeconds: 5, sourceImageUrl: STILL, script: "Hold." });
    old.beats[0].status = "generating";
    assert.throws(() => applyLongformSettings(old, { ...old, source_image_url: "https://example.com/new.jpg" }), /active clip/);
  });
});

describe("longform duration → beat count", () => {
  it("defaults 180s to 12 × 15s Wan 3.0 beats", () => {
    assert.equal(beatCountForDuration(180), 12);
    assert.equal(beatCountForDuration(LONGFORM_TARGET_DEFAULT), 12);
    assert.equal(beatCountForDuration(180, 5), 36);
    assert.equal(beatCountForDuration(180, 30), 6);
    assert.equal(beatCountForDuration(15), 1);
    assert.equal(beatCountForDuration(16), 2);
    assert.equal(beatCountForDuration(300, 15), 20);
    assert.equal(beatCountForDuration(9999), 80);
  });

  it("rounds a Spark planner cap onto the scene length instead of rejecting it", () => {
    assert.equal(longformPlanClipSeconds({ provider: "spark", videoModel: "ltx-2.5-distilled", beatSeconds: 10 }), 10);
    assert.equal(snapLongformPlanTarget(180, 10), 180);
    assert.equal(snapLongformPlanTarget(175, 10), 180);
    assert.equal(snapLongformPlanTarget(174, 10), 170);
    assert.equal(snapLongformPlanTarget(5, 10), 10);
    assert.equal(snapLongformPlanTarget(175, 15), 180);
    assert.equal(
      longformPlanTarget({ provider: "spark", video_model: "ltx-2.5-distilled", beat_seconds: 10, target_seconds: 175 }),
      180,
    );
    assert.equal(longformPlanClipSeconds({ provider: "fal", videoModel: "wan", beatSeconds: 15 }), 0);
    assert.equal(longformPlanTarget({ provider: "fal", beat_seconds: 15, target_seconds: 175 }), 175);
  });

  it("estimates fal calls before spend and stays honest about chained beats", () => {
    const e = estimateLongform({ targetSeconds: 180 });
    assert.equal(e.beat_count, 12);
    assert.equal(e.fal_calls, 12);
    assert.equal(e.beat_seconds, 15);
    assert.equal(e.planned_seconds, 180);
    assert.match(e.note, /Not one native/);
    assert.match(e.note, /last-frame/);
    assert.match(e.note, /\$/);
    assert.match(e.note, /run remaining/i);
    assert.equal(e.usd_720p, 18);
    assert.equal(e.needs_confirm, true);
    const five = estimateLongform({ targetSeconds: 180, beatSeconds: 5 });
    assert.equal(five.beat_count, 36);
  });

  it("lets a longer script raise beat count above the duration floor", () => {
    const script = Array.from({ length: 40 }, (_, i) => `beat ${i + 1}`).join("\n");
    const e = estimateLongform({ targetSeconds: 180, script });
    assert.equal(e.beat_count, 40);
    assert.equal(e.fal_calls, 40);
  });
});

describe("longform scene plan", () => {
  it("plans N empty beats from duration and duplicates beat-1 prompt", () => {
    const q = planLongformQueue({
      targetSeconds: 45,
      sourceImageUrl: STILL,
      fallbackPrompt: "same adult woman, soft walk",
    });
    assert.equal(q.recipe, LONGFORM_RECIPE);
    assert.equal(q.continuity, "last_frame");
    assert.equal(q.beats.length, 3);
    assert.equal(q.beat_seconds, 15);
    assert.equal(q.beats[0].seconds, 15);
    assert.equal(q.beats[0].source_image_url, STILL);
    assert.equal(q.beats[1].source_image_url, "");
    assert.equal(q.beats[1].from_prev_last, true);
    assert.equal(q.beats[0].prompt, "same adult woman, soft walk");
    assert.equal(q.beats[2].prompt, "same adult woman, soft walk");
  });

  it("keeps one written line as one scene instead of padding the target", () => {
    assert.deepEqual(parseScriptLines("a\n\n# comment\nb\n"), ["a", "b"]);
    assert.deepEqual(promptsForPlan("turn\nwalk", 4, "hold"), ["turn", "walk"]);
    assert.deepEqual(promptsForPlan("", 12, ""), []);
    const q = planLongformQueue({
      targetSeconds: 180,
      sourceImageUrl: STILL,
      script: "she turns to camera",
    });
    assert.equal(q.beats.length, 1);
    assert.match(q.beats[0].prompt, /turns to camera/);
    const several = planLongformQueue({
      targetSeconds: 45,
      sourceImageUrl: STILL,
      script: "she turns to camera\nshe walks to the stairs\nshe looks back",
    });
    assert.equal(several.beats.length, 3);
    assert.match(several.beats[1].prompt, /walks to the stairs/);
  });
});

describe("last-frame continuity", () => {
  it("chains the extracted last frame into the next beat source", () => {
    let q = planLongformQueue({ targetSeconds: 45, sourceImageUrl: STILL, fallbackPrompt: "walk" });
    q = { ...q, beats: q.beats.map((b, i) => (i === 0 ? { ...b, job_id: "child1", status: "ready" } : b)) };
    q = applyLastFrameToNext(q, 0, FRAME);
    assert.equal(q.beats[0].last_frame_url, FRAME);
    assert.equal(q.beats[1].source_image_url, FRAME);
    assert.equal(q.beats[1].from_prev_last, true);
    assert.equal(q.beats[2].source_image_url, "");
  });

  it("ripple resets later beats and re-chains only k+1", () => {
    let q = planLongformQueue({ targetSeconds: 45, sourceImageUrl: STILL, fallbackPrompt: "walk" });
    q = {
      ...q,
      beats: q.beats.map((b, i) => ({
        ...b,
        job_id: `j${i}`,
        status: i === 0 ? "ready" : "approved",
        last_frame_url: i === 0 ? "" : "/old.png",
      })),
    };
    q = rippleContinuityAfter(q, 0, FRAME);
    assert.equal(q.beats[1].source_image_url, FRAME);
    assert.equal(q.beats[1].status, "draft");
    assert.equal(q.beats[1].job_id, "");
    assert.equal(q.beats[2].status, "draft");
    assert.equal(q.beats[2].source_image_url, "");
    assert.equal(q.stitch_job_id, "");
  });

  it("without ripple, later approved clips stay put", () => {
    let q = planLongformQueue({ targetSeconds: 30, sourceImageUrl: STILL, fallbackPrompt: "walk" });
    q = {
      ...q,
      beats: q.beats.map((b, i) => ({
        ...b,
        job_id: `j${i}`,
        status: "approved" as const,
      })),
    };
    const next = applyLastFrameToNext(q, 0, FRAME);
    assert.equal(next.beats[1].source_image_url, FRAME);
    assert.equal(next.beats[1].status, "approved");
    assert.equal(next.beats[1].job_id, "j1");
  });

  it("blocks generate of beat 2 until beat 1 has a last frame", () => {
    const q = planLongformQueue({
      targetSeconds: 30,
      beatSeconds: 15,
      sourceImageUrl: STILL,
      fallbackPrompt: "walk",
    });
    const gate = canGenerateLongformBeat(q, q.beats[1].id);
    assert.equal(gate.ok, false);
    assert.match(gate.reason || "", /previous beat/i);
    assert.equal(canGenerateLongformBeat(q, q.beats[0].id).ok, true);
  });

  it("next generatable is beat 1, then stops until last-frame lands", () => {
    let q = planLongformQueue({ targetSeconds: 45, sourceImageUrl: STILL, fallbackPrompt: "walk" });
    assert.equal(nextGeneratableLongformBeat(q)?.id, q.beats[0].id);
    q = { ...q, beats: q.beats.map((b, i) => (i === 0 ? { ...b, status: "ready", job_id: "c1" } : b)) };
    assert.equal(nextGeneratableLongformBeat(q), null);
    q = applyLastFrameToNext(q, 0, FRAME);
    assert.equal(nextGeneratableLongformBeat(q)?.id, q.beats[1].id);
  });

  it("Go replans an empty or leftover-finished queue, not a mid-take", () => {
    const empty = parseLongformQueue({ source_image_url: STILL, beats: [] });
    assert.equal(longformNeedsNewPlan(empty), true);
    assert.equal(longformNeedsNewPlan({ ...empty, source_image_url: "" }), false);

    let planned = planLongformQueue({ targetSeconds: 30, sourceImageUrl: STILL, fallbackPrompt: "walk" });
    assert.equal(longformNeedsNewPlan(planned), false);

    const finished = {
      ...planned,
      beats: planned.beats.map((b, i) => ({ ...b, status: "approved" as const, job_id: `j${i}` })),
    };
    assert.equal(longformNeedsNewPlan(finished), true);

    const staleDrafts = {
      ...planned,
      source_image_url: STILL,
      beats: planned.beats.map((b, i) => ({
        ...b,
        status: "draft" as const,
        source_image_url: i === 0 ? "" : "",
      })),
    };
    assert.equal(longformNeedsNewPlan(staleDrafts), true);
  });
});

describe("longform stitch gate", () => {
  it("requires every beat approved", () => {
    let q = planLongformQueue({ targetSeconds: 30, sourceImageUrl: STILL, fallbackPrompt: "walk" });
    assert.equal(canStitchLongform(q).ok, false);
    q = {
      ...q,
      beats: q.beats.map((b, i) => ({ ...b, status: "approved" as const, job_id: `j${i}` })),
    };
    assert.equal(canStitchLongform(q).ok, true);
    const parsed = parseLongformQueue(q);
    assert.equal(parsed.recipe, LONGFORM_RECIPE);
    assert.equal(parsed.beats[0].source_image_url, STILL);
  });

  it("keeps spaces while typing a later beat prompt", () => {
    let q = planLongformQueue({ targetSeconds: 30, sourceImageUrl: STILL, fallbackPrompt: "walk" });
    q = applyLocalLongformBeatPatch(q, q.beats[1].id, { prompt: "she " });
    assert.equal(q.beats[1].prompt, "she ");
  });
});

describe("longform in-flight bind", () => {
  it("treats generating beats and running/queued children as in-flight", () => {
    let q = planLongformQueue({ targetSeconds: 30, sourceImageUrl: STILL, fallbackPrompt: "walk" });
    assert.equal(inFlightLongformBeats(q).length, 0);
    assert.equal(longformParentJobStatus(q), "queued");
    assert.equal(motion2PrimaryBusy(null, q), false);
    assert.equal(longformRunningNotice(q), null);

    q = markLongformBeatGenerating(q, q.beats[0].id, "cmtpvb0ov00bxky04j540zszh");
    assert.equal(inFlightLongformBeats(q).length, 1);
    assert.equal(longformParentJobStatus(q), "running");
    assert.equal(motion2PrimaryBusy(null, q), true);
    assert.equal(motion2PrimaryBusy("planning…", q), true);
    assert.match(longformRunningNotice(q) || "", /fal running… beat cmtpvb0ov00bxky04j540zszh/);
    assert.equal(longformAlreadyRunningReason(q, q.beats[0].id), "Beat is already generating");
    assert.equal(longformNeedsNewPlan(q), false);
    assert.equal(nextGeneratableLongformBeat(q), null);
  });

  it("binds a running child onto a draft beat after refresh (lost local stage)", () => {
    let q = planLongformQueue({ targetSeconds: 30, sourceImageUrl: STILL, fallbackPrompt: "walk" });
    q = { ...q, beats: q.beats.map((b, i) => (i === 0 ? { ...b, job_id: "child-run", status: "draft" as const } : b)) };
    const bound = applyChildJobsToLongformQueue(q, [{ id: "child-run", status: "running" }]);
    assert.equal(bound.beats[0].status, "generating");
    assert.equal(longformParentJobStatus(bound), "running");
    assert.match(longformRunningNotice(bound) || "", /fal running… beat child-run/);
  });

  it("marks the beat ready when the child is done — clip is showable", () => {
    let q = planLongformQueue({ targetSeconds: 30, sourceImageUrl: STILL, fallbackPrompt: "walk" });
    q = markLongformBeatGenerating(q, q.beats[0].id, "child-done");
    const ready = applyChildJobsToLongformQueue(q, [{ id: "child-done", status: "done" }]);
    assert.equal(ready.beats[0].status, "ready");
    assert.equal(ready.beats[0].job_id, "child-done");
    assert.equal(inFlightLongformBeats(ready).length, 0);
    assert.equal(motion2PrimaryBusy(null, ready), false);
  });

  it("rebinds via card.beat_id when the queue lost job_id", () => {
    let q = planLongformQueue({ targetSeconds: 30, sourceImageUrl: STILL, fallbackPrompt: "walk" });
    const parent = "cmtptqzm300bxl904apn9iimx";
    const rebound = bindLongformQueueToJobs(
      q,
      [
        {
          id: "cmtpvb0ov00bxky04j540zszh",
          status: "running",
          card: { queue_id: parent, beat_id: q.beats[0].id, longform: true, fal_model: "wan30-i2v" },
        },
      ],
      parent,
    );
    assert.equal(rebound.beats[0].status, "generating");
    assert.equal(rebound.beats[0].job_id, "cmtpvb0ov00bxky04j540zszh");
    assert.equal(longformParentJobStatus(rebound), "running");
  });

  it("ignores a running Motion 1 / other-queue child when binding", () => {
    let q = planLongformQueue({ targetSeconds: 30, sourceImageUrl: STILL, fallbackPrompt: "walk" });
    const left = bindLongformQueueToJobs(
      q,
      [
        {
          id: "motion1-child",
          status: "running",
          card: { queue_id: "someone-else", beat_id: q.beats[0].id },
        },
      ],
      "cmtptqzm300bxl904apn9iimx",
    );
    assert.equal(left.beats[0].status, "draft");
    assert.equal(left.beats[0].job_id, "");
  });

  it("shows a fal 422 policy failure loudly and holds Generate until dismiss/retry", () => {
    let q = planLongformQueue({ targetSeconds: 30, sourceImageUrl: STILL, fallbackPrompt: "walk" });
    q = markLongformBeatGenerating(q, q.beats[0].id, "cmtpvb0ov00bxky04j540zszh");
    const failed = markLongformBeatFromChildJob(q, "cmtpvb0ov00bxky04j540zszh", {
      status: "failed",
      error:
        'HTTP 422 — content_policy_violation — The content could not be processed because it contained material flagged by a content checker.',
    });
    assert.equal(failed.beats[0].status, "rejected");
    assert.equal(isFalContentPolicyError(failed.beats[0].error), true);
    assert.match(failed.beats[0].error, /fal content policy — clip not delivered/);
    assert.equal(failedHoldLongformBeats(failed).length, 1);
    assert.equal(motion2GenerateLocked(failed), true);
    assert.equal(motion2PrimaryBusy(null, failed), false);
    assert.equal(nextGeneratableLongformBeat(failed), null);
    assert.equal(canGenerateLongformBeat(failed, failed.beats[0].id).ok, false);
    assert.equal(canGenerateLongformBeat(failed, failed.beats[0].id, null, { retry: true }).ok, true);
    assert.match(formatLongformFalError(failed.beats[0].error), /clip not delivered/);
  });

  it("does not treat a finished child as idle Generate while stage is still set", () => {
    let q = planLongformQueue({ targetSeconds: 30, sourceImageUrl: STILL, fallbackPrompt: "walk" });
    q = { ...q, beats: q.beats.map((b, i) => (i === 0 ? { ...b, status: "ready" as const, job_id: "done1" } : b)) };
    assert.equal(motion2PrimaryBusy("fal running… beat done1", q), true);
    assert.equal(motion2PrimaryBusy(null, q), false);
  });
});

describe("longform generate 200 body", () => {
  it("treats refused / missing child as a loud client error (prod 200 no-op)", () => {
    assert.match(
      longformGenerateClientError({
        refused: true,
        reply: "Real-minor content is not allowed.",
      }) || "",
      /Real-minor/,
    );
    assert.match(longformGenerateClientError({}) || "", /Plan beats first/i);
    assert.equal(longformGenerateClientError({ child: { id: "job_1" } }), null);
    assert.equal(longformGenerateClientError({ already_running: true, child: { id: "job_1" } }), null);
    assert.equal(longformGenerateClientError({ dryRun: true, note: "no spend" }), null);
  });

  it("requires spend confirm when remaining N×30s Wan is over $5", () => {
    const q = planLongformQueue({
      targetSeconds: 180,
      beatSeconds: 30,
      sourceImageUrl: STILL,
      fallbackPrompt: "walk",
    });
    const spend = remainingLongformSpend(q);
    assert.equal(q.beats.length, 6);
    assert.equal(spend.seconds, 180);
    assert.equal(spend.usd, 18);
    assert.equal(spend.needs_confirm, true);
    assert.match(spend.message, /\$18/);
    const cheap = planLongformQueue({
      targetSeconds: 15,
      beatSeconds: 15,
      sourceImageUrl: STILL,
      fallbackPrompt: "walk",
    });
    assert.equal(remainingLongformSpend(cheap).needs_confirm, false);
    assert.equal(parseLongformQueue(q).auto_advance, false);
  });

  it("does not treat the default negative's child/minor tokens as a prompt refuse", () => {
    assert.match(DEFAULT_MOTION_NEGATIVE, /\bchild\b/);
    assert.equal(
      isBlockedStudioRequest(`${DEFAULT_MOTION_PROMPT}\n${DEFAULT_MOTION_NEGATIVE}`).blocked,
      true,
      "concatenating negative is the Motion 2 prod trap",
    );
    assert.equal(isBlockedStudioRequest(DEFAULT_MOTION_PROMPT).blocked, false);
  });
});


describe("saved clip review", () => {
  it("preserves approval and rejection when completed jobs are rebound on reopen", () => {
    for (const status of ["approved", "rejected"] as const) {
      const queue = planLongformQueue({ targetSeconds: 15, sourceImageUrl: STILL, script: "Garden" });
      queue.beats[0] = { ...queue.beats[0], job_id: "reviewed-child", status, error: "" };
      const restored = bindLongformQueueToJobs(queue, [{ id: "reviewed-child", status: "done", card: { queue_id: "parent", beat_id: queue.beats[0].id } }], "parent");
      assert.equal(restored.beats[0].status, status);
      assert.equal(canStitchLongform(restored).ok, status === "approved");
    }
  });
});

it("a blank scene is not filled with the canned prompt and cannot render", () => {
  const queue = emptyLongformQueue({
    provider: "spark",
    video_model: "ltx-2.5-distilled",
    source_image_url: STILL,
    beats: [emptyLongformBeat({ prompt: "She turns, then smiles, then looks back.", ltx_lora_strength: 0.65, ltx_image_strength: 0.9, ltx_smooth_motion: true, source_image_url: STILL })],
  });
  const second = newLongformScene(queue, 1);
  assert.equal(second.prompt, "");
  assert.notEqual(second.prompt, queue.beats[0].prompt);
  assert.equal(second.ltx_lora_strength, 0.65);
  assert.equal(second.ltx_image_strength, 0.9);
  assert.equal(second.ltx_smooth_motion, true);
  const blank = emptyLongformBeat({ prompt: "  ", source_image_url: STILL });
  assert.equal(blank.prompt, "");
  assert.notEqual(blank.prompt, DEFAULT_MOTION_PROMPT);
  const blocked = { ...queue, beats: [queue.beats[0], blank] };
  assert.equal(canGenerateLongformBeat(blocked, blank.id).reason, "Scene 2 needs an action.");
  assert.equal(nextGeneratableLongformBeat({ ...blocked, beats: [{ ...queue.beats[0], status: "approved", job_id: "done" }, blank] }), null);
  assert.match(longformSceneNeedsAction({ ...blocked, beats: [{ ...queue.beats[0], status: "approved", job_id: "done" }, blank] }) || "", /Scene 2 needs an action/);
  assert.match(longformShortPromptWarning({ prompt: "She turns once.", hasImage: true, imageStrength: 0.9 }) || "", /strong photo lock/);
  assert.equal(longformShortPromptWarning({ prompt: "She turns once, then steps forward, looks back over her shoulder, and smiles at the camera.", hasImage: true, imageStrength: 0.9 }), null);
});

it("does not replace the reviewed take with an older completed generation", () => {
  const queue = planLongformQueue({ targetSeconds: 15, sourceImageUrl: STILL, script: "Garden" });
  queue.beats[0] = { ...queue.beats[0], job_id: "new-take", status: "approved" };
  const restored = bindLongformQueueToJobs(queue, [{ id: "old-take", status: "done", card: { queue_id: "parent", beat_id: queue.beats[0].id } }], "parent");
  assert.equal(restored.beats[0].job_id, "new-take");
  assert.equal(restored.beats[0].status, "approved");
});

describe("apply effect settings to remaining scenes", () => {
  function take() {
    return emptyLongformQueue({
      provider: "spark",
      video_model: "ltx-2.5-distilled",
      ltx_addons: "both",
      beats: [
        emptyLongformBeat({
          id: "scene-1",
          prompt: "Opening stays",
          negative_prompt: "neg-1",
          seed: 11,
          source_image_url: "https://example.com/one.png",
          end_image_url: "https://example.com/end-1.png",
          ltx_lora_strength: 0.1,
          ltx_image_strength: 0.55,
          ltx_smooth_motion: false,
          seconds: 5,
          audio: false,
        }),
        emptyLongformBeat({
          id: "scene-2",
          prompt: "Source action",
          negative_prompt: "neg-2",
          seed: 22,
          source_image_url: "https://example.com/two.png",
          end_image_url: "https://example.com/end-2.png",
          last_frame_url: "/api/generate/jobs/child/image?i=1",
          from_prev_last: true,
          ltx_lora_strength: 0.4,
          ltx_image_strength: 0.8,
          ltx_smooth_motion: true,
          ltx_resolution: "1080p",
          resolution: "1080p",
          aspect: "16:9",
          seconds: 10,
          audio: true,
          slow_mo: true,
          status: "ready",
          job_id: "source-job",
        }),
        emptyLongformBeat({
          id: "scene-3",
          prompt: "Third action",
          negative_prompt: "neg-3",
          seed: 33,
          source_image_url: "https://example.com/three.png",
          end_image_url: "https://example.com/end-3.png",
          from_prev_last: true,
          ltx_lora_strength: 0.2,
          ltx_image_strength: 0.6,
          ltx_smooth_motion: false,
          seconds: 5,
          audio: false,
          slow_mo: false,
          status: "approved",
          job_id: "third-job",
        }),
        emptyLongformBeat({
          id: "scene-4",
          prompt: "Fourth action",
          negative_prompt: "neg-4",
          seed: 44,
          source_image_url: "https://example.com/four.png",
          from_prev_last: true,
          ltx_lora_strength: 0.7,
          ltx_image_strength: 0.9,
          ltx_smooth_motion: false,
          seconds: 15,
        }),
      ],
    });
  }

  it("copies look settings forward and leaves prompts, images, and seeds", () => {
    const queue = take();
    const applied = applyLongformEffectsToRemaining(queue, "scene-2", "copy");
    assert.equal(applied.changed, 2);
    assert.match(applied.summary, /Copied scene 2's effect settings to 2 later scenes/);
    assert.equal(applied.queue.beats[0].ltx_lora_strength, 0.1);
    assert.equal(applied.queue.beats[1], queue.beats[1]);
    for (const beat of applied.queue.beats.slice(2)) {
      assert.equal(beat.ltx_lora_strength, 0.4);
      assert.equal(beat.ltx_image_strength, 0.8);
      assert.equal(beat.ltx_smooth_motion, true);
      assert.equal(beat.slow_mo, true);
      assert.equal(beat.audio, true);
      assert.equal(beat.seconds, 10);
      assert.equal(beat.resolution, "1080p");
      assert.equal(beat.ltx_resolution, "1080p");
      assert.equal(beat.aspect, "16:9");
    }
    assert.equal(applied.queue.beats[2].prompt, "Third action");
    assert.equal(applied.queue.beats[2].negative_prompt, "neg-3");
    assert.equal(applied.queue.beats[2].seed, 33);
    assert.equal(applied.queue.beats[2].source_image_url, "https://example.com/three.png");
    assert.equal(applied.queue.beats[2].end_image_url, "https://example.com/end-3.png");
    assert.equal(applied.queue.beats[2].from_prev_last, true);
    assert.equal(applied.queue.beats[2].job_id, "third-job");
    assert.equal(applied.queue.beats[3].prompt, "Fourth action");
    assert.equal(applied.queue.beats[3].seed, 44);
    assert.equal(applied.queue.beats[3].source_image_url, "https://example.com/four.png");
    const reloaded = parseLongformQueue(applied.queue);
    assert.equal(reloaded.beats[2].ltx_lora_strength, 0.4);
    assert.equal(reloaded.beats[2].prompt, "Third action");
    assert.equal(reloaded.beats[2].seed, 33);
  });

  it("raises strength 10% per later scene and clamps at the control maximum", () => {
    const queue = take();
    const applied = applyLongformEffectsToRemaining(queue, "scene-2", "ramp");
    assert.deepEqual(applied.queue.beats.map((beat) => beat.ltx_lora_strength), [0.1, 0.4, 0.44, 0.484]);
    assert.deepEqual(applied.queue.beats.map((beat) => beat.ltx_image_strength), [0.55, 0.8, 0.88, 0.968]);
    assert.match(applied.summary, /LoRA 0\.40 → 0\.44 → 0\.484/);
    assert.equal(applied.queue.beats[2].seconds, 10);
    assert.equal(applied.queue.beats[2].prompt, "Third action");
    assert.equal(applied.queue.beats[2].seed, 33);
    assert.equal(applied.queue.beats[3].source_image_url, "https://example.com/four.png");
    const reloaded = parseLongformQueue(applied.queue);
    assert.equal(reloaded.beats[3].ltx_lora_strength, 0.484);

    const strong = emptyLongformQueue({
      beats: [
        emptyLongformBeat({ id: "a", prompt: "A", ltx_lora_strength: 0.95, ltx_image_strength: 0.95 }),
        emptyLongformBeat({ id: "b", prompt: "B", seed: 2, source_image_url: "https://example.com/b.png" }),
        emptyLongformBeat({ id: "c", prompt: "C", seed: 3 }),
        emptyLongformBeat({ id: "d", prompt: "D", seed: 4 }),
      ],
    });
    const capped = applyLongformEffectsToRemaining(strong, "a", "ramp");
    assert.deepEqual(capped.queue.beats.map((beat) => beat.ltx_lora_strength), [0.95, 1, 1, 1]);
    assert.deepEqual(capped.queue.beats.map((beat) => beat.ltx_image_strength), [0.95, 1, 1, 1]);
    assert.match(capped.summary, /LoRA stops at 1\.00/);
    assert.match(capped.summary, /Image strength stops at 1\.00/);
    assert.equal(capped.queue.beats[1].prompt, "B");
    assert.equal(capped.queue.beats[1].seed, 2);
    assert.equal(capped.queue.beats[1].source_image_url, "https://example.com/b.png");
    assert.equal(applyLongformEffectsToRemaining(strong, "d", "copy").changed, 0);
    assert.match(applyLongformEffectsToRemaining(strong, "missing", "copy").summary, /not in this plan/);
  });

  it("undo restores the previous effect settings, including after a scene id changes", () => {
    const queue = take();
    const applied = applyLongformEffectsToRemaining(queue, "scene-2", "ramp");
    const undone = undoLongformEffectApply(applied.queue, queue, "scene-2");
    assert.equal(undone.beats[2].ltx_lora_strength, 0.2);
    assert.equal(undone.beats[2].ltx_image_strength, 0.6);
    assert.equal(undone.beats[2].ltx_smooth_motion, false);
    assert.equal(undone.beats[2].seconds, 5);
    assert.equal(undone.beats[2].prompt, "Third action");
    assert.equal(undone.beats[3].ltx_lora_strength, 0.7);
    assert.equal(undone.beats[0].ltx_lora_strength, 0.1);

    const renumbered = {
      ...applied.queue,
      beats: applied.queue.beats.map((beat, index) => index < 2 ? beat : { ...beat, id: `new-${index}` }),
    };
    const restored = undoLongformEffectApply(renumbered, queue, "scene-2");
    assert.equal(restored.beats[2].id, "new-2");
    assert.equal(restored.beats[2].ltx_lora_strength, 0.2);
    assert.equal(restored.beats[2].seed, 33);
    assert.equal(restored.beats[2].prompt, "Third action");
    assert.equal(restored.beats[3].ltx_lora_strength, 0.7);
  });

  it("shows the apply controls on each scene with a hover explanation", () => {
    const src = readFileSync(new URL("../app/generate/longform-queue.tsx", import.meta.url), "utf8");
    assert.match(src, /Apply to remaining scenes/);
    assert.match(src, /Apply to remaining, \+10% each scene/);
    assert.match(src, /<ControlNote>\{applyEffectTip/);
    assert.equal(src.includes('className="gen-apply-tip"'), false);
  });
});
