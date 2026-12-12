import { test } from "node:test";
import assert from "node:assert/strict";
import { ltx25CardSchema, ltx25Validation, ltx25AddonLabel, ltxAddonMode, ltxAddonUsesLora, ltxHeartbeatSupportsAddons, isLtx25Recipe, ltx25SeedInput, ltx25SubmitCard, ltxLoraStrengthForScene, ltxImageStrengthForScene, ltxSmoothMotionForScene, ltxRenderOptionsForScene, ltxSceneHasImage, formatLtxStrength, LTX25_SEED_DEFAULT, LTX25_SEED_ERROR, LTX25_SEED_MAX, LTX25_LORA_STRENGTH_ERROR, LTX25_IMAGE_STRENGTH_ERROR, LTX25_LORA_STRENGTH_DEFAULT, LTX25_LORA_STRENGTH_LEGACY } from "./generate-ltx25";
import { ltx25BigJob, ltxAspectAllowed, ltxDurationAllowed, ltxProfile, ltxSceneCard } from "./generate-ltx25-presets";
import { beginLtxBigJob, ltx25SystemdArgs, LTX25_BIG_FREE_KIB, LTX25_WATCHDOG_FREE_KIB, LTX_COMFY_PORTS, queueBusy, releaseIdleCache } from "./generate-ltx25-worker";
import { emptyLongformBeat, emptyLongformQueue, parseLongformBeat, parseLongformQueue, estimateLongformQueue, reconcileSceneEdits, motionCardFromLongformBeat } from "./generate-longform";
import { generateOutputMediaType } from "./generate-output-media";

test("LTX offers only the tested size and length pairs", () => {
  for (const seconds of [5, 10, 15, 20]) assert.equal(ltxDurationAllowed("720p", seconds), true);
  for (const seconds of [5, 10]) {
    assert.equal(ltxDurationAllowed("1080p", seconds), true);
    assert.equal(ltxDurationAllowed("2k", seconds), true);
    assert.equal(ltx25Validation({ prompt: "test", resolution: "2k", seconds }), null);
  }
  for (const change of [{ resolution: "1080p", seconds: 15 }, { resolution: "1080p", seconds: 20 }, { resolution: "2k", seconds: 20 }, { resolution: "4k", seconds: 5 }]) {
    assert.match(ltx25Validation({ prompt: "test", ...change }) || "", /not offered/);
  }
  assert.equal(ltx25BigJob("2k", 5), true);
  assert.equal(ltx25BigJob("2k", 10), true);
  assert.equal(ltx25BigJob("1080p", 10), true);
  assert.equal(ltx25BigJob("720p", 15), true);
  assert.equal(ltx25BigJob("720p", 20), true);
  assert.equal(ltx25BigJob("720p", 10), false);
  assert.equal(ltx25BigJob("1080p", 5), false);
  const big = ltx25SystemdArgs("job", "/python", "/render.py", "/folder", true).join(" ");
  assert.match(big, /MemoryMax=110G/);
  assert.match(big, /MemorySwapMax=0/);
  assert.match(big, /RuntimeMaxSec=3600/);
  assert.match(big, new RegExp(`LTX25_MEM_FLOOR_KIB=${LTX25_WATCHDOG_FREE_KIB}`));
  const small = ltx25SystemdArgs("job", "/python", "/render.py", "/folder", false).join(" ");
  assert.match(small, /MemoryMax=20G/);
  assert.match(small, /RuntimeMaxSec=1800/);
  assert.doesNotMatch(small, /LTX25_MEM_FLOOR_KIB/);
});

test("a big LTX job stops Qwen only when nothing else is rendering and memory is free", async () => {
  const calls: string[] = [];
  const deps = {
    anyUnitActive: async () => false,
    timerActive: async () => true,
    pauseTimer: async () => { calls.push("pause"); },
    resumeTimer: async () => { calls.push("resume"); },
    qwenRunning: async () => true,
    stopQwen: async () => { calls.push("stop"); },
    startQwen: async () => { calls.push("start"); },
    memAvailableKib: async () => LTX25_BIG_FREE_KIB,
  };
  const ready = await beginLtxBigJob(deps);
  assert.equal(ready.ready, true);
  assert.deepEqual(calls, ["pause", "stop"]);
  calls.length = 0;
  const busy = await beginLtxBigJob({ ...deps, anyUnitActive: async () => true });
  assert.equal(busy.ready, false);
  assert.deepEqual(calls, []);
  const low = await beginLtxBigJob({ ...deps, anyUnitActive: async () => false, memAvailableKib: async () => LTX25_BIG_FREE_KIB - 1 });
  assert.equal(low.ready, false);
  assert.equal(low.hold?.stoppedQwen, true);
  assert.deepEqual(calls, ["pause", "stop"]);
});

test("16:9 is sent for 720p, 1080p, and 2K, and 2K stays a big job", () => {
  for (const resolution of ["720p", "1080p", "2k"] as const) {
    assert.equal(ltxAspectAllowed(resolution, "16:9"), true);
    assert.equal(ltxAspectAllowed(resolution, "9:16"), true);
    const card = ltx25SubmitCard({ prompt: "A boat on water", aspect: "16:9", resolution, seconds: 5 });
    assert.equal(card.error, null);
    assert.equal(card.card?.aspect, "16:9");
    assert.equal(card.card?.resolution, resolution);
  }
  for (const seconds of [5, 10] as const) {
    const wide2k = ltx25SubmitCard({ prompt: "A boat on water", aspect: "16:9", resolution: "2k", seconds });
    assert.equal(wide2k.error, null);
    assert.equal(wide2k.card?.aspect, "16:9");
    assert.equal(wide2k.card?.resolution, "2k");
    assert.equal(wide2k.card?.seconds, seconds);
    assert.equal(ltxProfile("2k", seconds), `2k:${seconds}`);
    assert.equal(ltx25BigJob("2k", seconds), true);
  }
  const beat = emptyLongformBeat({ prompt: "A boat on water", aspect: "16:9", seconds: 10, ltx_resolution: "2k", source_image_url: "https://example.com/still.png", audio: true });
  const motion = motionCardFromLongformBeat(beat);
  const fromScene = ltx25SubmitCard({ ...motion, resolution: ltxSceneCard(beat).resolution, end_image_url: "", slow_mo: false });
  assert.equal(fromScene.error, null);
  assert.equal(fromScene.card?.aspect, "16:9");
  assert.equal(fromScene.card?.resolution, "2k");
  assert.equal(fromScene.card?.seconds, 10);
  assert.equal(ltx25Validation(ltxSceneCard(beat)), null);
});

test("LTX rejects unsupported settings instead of silently altering clips", () => {
  const valid = { prompt: "A boat on water", aspect: "16:9", seconds: 5, audio: true };
  assert.equal(ltx25Validation(valid), null);
  for (const change of [{ seconds: 7 }, { aspect: "auto" }, { end_image_url: "https://example.com/end.png" }, { slow_mo: true }]) {
    assert.ok(ltx25Validation({ ...valid, ...change }));
  }
  assert.equal(ltx25CardSchema.parse({ prompt: "test" }).audio, false);
  assert.equal(ltx25CardSchema.parse({ prompt: "test" }).addons, "off");
  assert.equal(ltx25CardSchema.parse({ prompt: "test", addons: "both" }).addons, "both");
  assert.equal(ltx25CardSchema.parse({ prompt: "test", addons: "encoder" }).addons, "encoder");
  assert.equal(ltx25CardSchema.parse({ prompt: "test", addons: "lora" }).addons, "lora");
  assert.match(ltx25Validation({ prompt: "test", addons: "experimental" }) || "", /add-ons/i);
  assert.equal(ltx25AddonLabel("off"), "Stock encoder");
  assert.equal(ltx25AddonLabel(undefined), "Stock encoder");
  assert.equal(ltxAddonMode("nope"), "off");
  assert.equal(ltx25AddonLabel("both"), "Abliterated encoder + NSFW LoRA");
  assert.equal(ltxHeartbeatSupportsAddons({ profiles: ["720p:5"] }), false);
  assert.equal(ltxHeartbeatSupportsAddons({ addons: true }), true);
  assert.equal(isLtx25Recipe("spark-wan-i2v"), false);
});

test("LTX seed stays 42 until chosen and rejects values outside the schema", () => {
  assert.equal(ltx25CardSchema.parse({ prompt: "test" }).seed, LTX25_SEED_DEFAULT);
  assert.equal(ltx25CardSchema.parse({ prompt: "test", seed: 0 }).seed, 0);
  assert.equal(ltx25CardSchema.parse({ prompt: "test", seed: LTX25_SEED_MAX }).seed, LTX25_SEED_MAX);
  assert.equal(ltx25Validation({ prompt: "test", seed: -1 }), LTX25_SEED_ERROR);
  assert.equal(ltx25Validation({ prompt: "test", seed: LTX25_SEED_MAX + 1 }), LTX25_SEED_ERROR);
  assert.equal(ltx25Validation({ prompt: "test", seed: 1.5 }), LTX25_SEED_ERROR);
  assert.equal(ltx25SeedInput(""), 0);
  assert.equal(ltx25SeedInput("42"), 42);
  assert.equal(ltx25SeedInput(" 7 "), 7);
  assert.equal(ltx25SeedInput("07"), 7);
  assert.equal(ltx25SeedInput("00"), 0);
  assert.equal(ltx25SeedInput(String(LTX25_SEED_MAX)), LTX25_SEED_MAX);
  assert.equal(ltx25SeedInput("-1"), null);
  assert.equal(ltx25SeedInput("1.5"), null);
  assert.equal(ltx25SeedInput("2147483648"), null);
  assert.equal(ltx25SeedInput("1e2"), null);
  const same = ltx25SubmitCard({ prompt: "A boat on water", aspect: "16:9", seconds: 5, seed: 42 });
  const other = ltx25SubmitCard({ prompt: "A boat on water", aspect: "16:9", seconds: 5, seed: 7 });
  assert.equal(same.error, null);
  assert.equal(same.card?.seed, 42);
  assert.equal(other.card?.seed, 7);
  assert.notEqual(JSON.stringify(same.card), JSON.stringify(other.card));
  assert.equal(JSON.stringify(ltx25SubmitCard({ prompt: "A boat on water", aspect: "16:9", seconds: 5, seed: 42 }).card), JSON.stringify(same.card));
  assert.equal(ltx25SubmitCard({ prompt: "A boat on water", seed: -1 }).error, LTX25_SEED_ERROR);
  assert.equal(ltx25SubmitCard({ prompt: "A boat on water" }).card?.seed, 42);
});

test("LTX longform scenes keep the stored beat seed, including 0", () => {
  const beat = emptyLongformBeat({ prompt: "A boat on water", seed: 0, aspect: "16:9", seconds: 5, ltx_resolution: "720p", source_image_url: "https://example.com/still.png" });
  assert.equal(beat.seed, 0);
  assert.equal(motionCardFromLongformBeat(beat).seed, 0);
  assert.equal(ltx25CardSchema.parse({ ...motionCardFromLongformBeat(beat), resolution: "720p", addons: "off" }).seed, 0);
  assert.equal(ltx25CardSchema.parse(ltxSceneCard(beat)).seed, 0);
  assert.equal(ltx25CardSchema.parse(ltxSceneCard({ ...beat, seed: 99 })).seed, 99);
  assert.equal(ltx25Validation(ltxSceneCard({ ...beat, seed: -1 })), LTX25_SEED_ERROR);
  const saved = emptyLongformBeat({ status: "approved", job_id: "saved", prompt: "A boat on water", seed: 0 });
  const queue = emptyLongformQueue({ provider: "spark", video_model: "ltx-2.5-distilled", beats: [saved] });
  const next = reconcileSceneEdits(queue, { ...queue, beats: [{ ...saved, seed: 11 }] });
  assert.equal(next.beats[0].seed, 11);
  assert.equal(next.beats[0].status, "draft");
  assert.equal(next.beats[0].job_id, "");
  assert.notEqual(next.beats[0].id, saved.id);
});

test("LTX selection persists separately from hosting and preserves existing scenes", () => {
  const original = emptyLongformQueue();
  const selected = parseLongformQueue({ ...original, provider: "spark", video_model: "ltx-2.5-distilled" });
  assert.equal(selected.video_model, "ltx-2.5-distilled");
  assert.equal(selected.provider, "spark");
  assert.deepEqual(selected.beats, original.beats);
  assert.equal(estimateLongformQueue(selected).remaining_usd_720p, 0);
  assert.equal(parseLongformQueue(original).video_model, "wan");
  assert.equal(generateOutputMediaType("redacted", "spark-ltx25-i2v", 0), "video");
  assert.equal(generateOutputMediaType("frame.png", "spark-ltx25-i2v", 1), "image");
});


test("LTX add-on choice persists on the project and on the clip that used it", () => {
  assert.equal(emptyLongformQueue().ltx_addons, "off");
  const selected = parseLongformQueue({ provider: "spark", video_model: "ltx-2.5-distilled", ltx_addons: "both" });
  assert.equal(selected.ltx_addons, "both");
  assert.equal(parseLongformQueue({ ltx_addons: "experimental" }).ltx_addons, "off");
  assert.equal(parseLongformBeat({ id: "clip", ltx_addons: "encoder" }).ltx_addons, "encoder");
  assert.equal(parseLongformBeat({ id: "clip", ltx_addons: "nope" }).ltx_addons, undefined);
  const saved = emptyLongformBeat({ status: "approved", job_id: "saved", prompt: "saved", ltx_addons: "lora" });
  const original = emptyLongformQueue({ provider: "spark", video_model: "ltx-2.5-distilled", ltx_addons: "lora", beats: [saved, emptyLongformBeat({ prompt: "new" })] });
  const switched = reconcileSceneEdits(original, { ...original, ltx_addons: "both" });
  assert.equal(switched.ltx_addons, "both");
  assert.equal(switched.beats[0].job_id, "saved");
  assert.equal(switched.beats[0].ltx_addons, "lora");
  const edited = reconcileSceneEdits(original, { ...original, beats: original.beats.map((beat, index) => index === 1 ? { ...beat, prompt: "changed" } : beat) });
  assert.equal(edited.beats[0].ltx_addons, "lora");
  assert.equal(edited.beats[1].job_id, "");
  assert.equal(edited.beats[1].ltx_addons, undefined);
});

test("LTX strength clamps into range and stays absent when a queued job has none", () => {
  const legacy = ltx25CardSchema.parse({ prompt: "test" });
  assert.equal(legacy.lora_strength, undefined);
  assert.equal(legacy.image_strength, undefined);
  assert.equal(legacy.smooth_motion, undefined);
  assert.equal(JSON.parse(JSON.stringify(legacy)).lora_strength, undefined);
  assert.equal(ltx25CardSchema.parse({ prompt: "test", lora_strength: 1.5 }).lora_strength, 1);
  assert.equal(ltx25CardSchema.parse({ prompt: "test", lora_strength: -0.2 }).lora_strength, 0);
  assert.equal(ltx25CardSchema.parse({ prompt: "test", lora_strength: 0 }).lora_strength, 0);
  assert.equal(ltx25CardSchema.parse({ prompt: "test", lora_strength: 0.45 }).lora_strength, 0.45);
  assert.equal(ltx25CardSchema.parse({ prompt: "test", lora_strength: "0.40" }).lora_strength, 0.4);
  assert.equal(ltx25CardSchema.parse({ prompt: "test", lora_strength: 0.484 }).lora_strength, 0.484);
  assert.equal(formatLtxStrength(0.484), "0.484");
  assert.equal(formatLtxStrength(0.4), "0.4");
  assert.equal(formatLtxStrength(0.45), "0.45");
  assert.equal(ltx25CardSchema.parse({ prompt: "test", image_strength: 0.2 }).image_strength, 0.5);
  assert.equal(ltx25CardSchema.parse({ prompt: "test", image_strength: 2 }).image_strength, 1);
  assert.equal(ltx25CardSchema.parse({ prompt: "test", image_strength: 0.8 }).image_strength, 0.8);
  assert.equal(ltx25Validation({ prompt: "test", lora_strength: "spicy" }), LTX25_LORA_STRENGTH_ERROR);
  assert.equal(ltx25Validation({ prompt: "test", image_strength: true }), LTX25_IMAGE_STRENGTH_ERROR);
  assert.equal(ltx25Validation({ prompt: "test", smooth_motion: "yes" }), "Smooth motion must be on or off.");
  assert.equal(ltx25CardSchema.parse({ prompt: "test", smooth_motion: true, addons: "lora", lora_strength: LTX25_LORA_STRENGTH_DEFAULT }).lora_strength, 0.4);
  assert.equal(ltxAddonUsesLora("both"), true);
  assert.equal(ltxAddonUsesLora("encoder"), false);
});

test("Motion 2 scenes keep separate LoRA strengths and legacy clips stay at full strength", () => {
  const first = emptyLongformBeat({ id: "scene-1", prompt: "Scene one", ltx_lora_strength: 0.3, ltx_image_strength: 0.6, ltx_smooth_motion: true, source_image_url: "https://example.com/a.png" });
  const second = emptyLongformBeat({ id: "scene-2", prompt: "Scene two", ltx_lora_strength: 1.4, ltx_smooth_motion: false, from_prev_last: true });
  const queue = parseLongformQueue({ provider: "spark", video_model: "ltx-2.5-distilled", ltx_addons: "both", beats: [first, second] });
  assert.equal(queue.beats[0].ltx_lora_strength, 0.3);
  assert.equal(queue.beats[0].ltx_image_strength, 0.6);
  assert.equal(queue.beats[1].ltx_lora_strength, 1);
  assert.equal(queue.beats[1].ltx_smooth_motion, false);
  assert.equal(ltxLoraStrengthForScene(queue.beats[0]), 0.3);
  assert.equal(ltxLoraStrengthForScene(queue.beats[1]), 1);
  assert.equal(ltxLoraStrengthForScene(emptyLongformBeat({ prompt: "draft" })), LTX25_LORA_STRENGTH_DEFAULT);
  assert.equal(ltxLoraStrengthForScene(emptyLongformBeat({ prompt: "saved", job_id: "old-job" })), LTX25_LORA_STRENGTH_LEGACY);
  assert.equal(ltxImageStrengthForScene(emptyLongformBeat({ prompt: "draft" })), 0.8);
  assert.equal(ltxImageStrengthForScene({ ltx_image_strength: 0.1 }), 0.5);
  assert.equal(ltxSmoothMotionForScene(emptyLongformBeat({ prompt: "draft" })), true);
  assert.equal(ltxSmoothMotionForScene(emptyLongformBeat({ prompt: "saved", job_id: "old-job" })), false);
  assert.equal(ltxSmoothMotionForScene({ ltx_smooth_motion: false, job_id: "" }), false);
  assert.deepEqual(ltxRenderOptionsForScene(queue.beats[0], "both", 0), { smooth_motion: true, image_strength: 0.6, lora_strength: 0.3 });
  assert.deepEqual(ltxRenderOptionsForScene(queue.beats[1], "encoder", 1), { smooth_motion: false, image_strength: 0.8 });
  assert.equal(ltxSceneHasImage({ source_image_url: "", from_prev_last: false }, 1), false);
  assert.equal(ltxSceneHasImage({ from_prev_last: true }, 1), true);
  const edited = reconcileSceneEdits(queue, { ...queue, beats: queue.beats.map((beat, index) => index === 1 ? { ...beat, ltx_lora_strength: 0.6 } : beat) });
  assert.equal(edited.beats[0].job_id, queue.beats[0].job_id);
  assert.equal(edited.beats[0].ltx_lora_strength, 0.3);
  assert.equal(edited.beats[1].ltx_lora_strength, 0.6);
  assert.equal(edited.beats[1].status, "draft");
});

test("scene quality survives save/reload and only edits unrendered clips", async () => {
  const {emptyLongformBeat,reconcileSceneEdits}=await import("./generate-longform");
  const original=emptyLongformQueue({provider:"spark",video_model:"ltx-2.5-distilled",beats:[emptyLongformBeat({status:"approved",job_id:"saved",prompt:"saved"}),emptyLongformBeat({prompt:"new"})]});
  const next=reconcileSceneEdits(original,{...original,ltx_resolution:"1080p",beats:original.beats.map(b=>b.status==="draft"?{...b,ltx_resolution:"1080p",seconds:10}:b)});
  const restored=parseLongformQueue(next);
  assert.equal(restored.ltx_resolution,"1080p");assert.equal(restored.beats[1].ltx_resolution,"1080p");assert.equal(restored.beats[1].seconds,10);
  assert.equal(restored.beats[0].job_id,"saved");assert.equal(restored.beats[0].status,"approved");
});

function refusedComfy(code = "ECONNREFUSED") {
  return Object.assign(new TypeError("fetch failed"), {
    cause: Object.assign(new Error(`connect ${code} 127.0.0.1:8190`), { code, syscall: "connect" }),
  });
}

test("a refused or unreachable ComfyUI port counts as idle", async () => {
  assert.deepEqual(LTX_COMFY_PORTS, [8190]);
  assert.equal(await queueBusy(8190, async () => { throw refusedComfy(); }), false);
  assert.equal(await queueBusy(8190, async () => { throw refusedComfy("EHOSTUNREACH"); }), false);
  assert.equal(await queueBusy(8190, async () => { throw refusedComfy("ENETUNREACH"); }), false);
  const timeout = new Error("The operation was aborted due to timeout");
  timeout.name = "TimeoutError";
  assert.equal(await queueBusy(8190, async () => { throw timeout; }), false);
  assert.equal(await queueBusy(59991), false, "a closed port is idle");
  const freed: string[] = [];
  await releaseIdleCache(async (url) => {
    freed.push(String(url));
    throw refusedComfy();
  });
  assert.deepEqual(freed, ["http://127.0.0.1:8190/free"]);
  await releaseIdleCache(async () => fetch("http://127.0.0.1:59991/free", { signal: AbortSignal.timeout(3000) }));
  assert.equal(await queueBusy(8190, async () => Response.json({ queue_running: [{ prompt_id: "busy" }], queue_pending: [] })), true);
  assert.equal(await queueBusy(8190, async () => Response.json({ queue_running: [], queue_pending: [] })), false);
  await assert.rejects(queueBusy(8190, async () => { throw new Error("disk full"); }), /disk full/);
  await assert.rejects(queueBusy(8190, async () => new Response("", { status: 503 })), /Local GPU queue unavailable/);
  await assert.rejects(releaseIdleCache(async () => new Response("", { status: 500 })), /Could not release idle ComfyUI model cache/);
});
