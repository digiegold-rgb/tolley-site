import { test } from "node:test";
import assert from "node:assert/strict";
import { ltx25CardSchema, ltx25Validation, ltx25AddonLabel, ltxAddonMode, ltxHeartbeatSupportsAddons, isLtx25Recipe, ltx25SeedInput, ltx25SubmitCard, LTX25_SEED_DEFAULT, LTX25_SEED_ERROR, LTX25_SEED_MAX } from "./generate-ltx25";
import { ltxSceneCard } from "./generate-ltx25-presets";
import { emptyLongformBeat, emptyLongformQueue, parseLongformBeat, parseLongformQueue, estimateLongformQueue, reconcileSceneEdits, motionCardFromLongformBeat } from "./generate-longform";
import { generateOutputMediaType } from "./generate-output-media";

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

test("scene quality survives save/reload and only edits unrendered clips", async () => {
  const {emptyLongformBeat,reconcileSceneEdits}=await import("./generate-longform");
  const original=emptyLongformQueue({provider:"spark",video_model:"ltx-2.5-distilled",beats:[emptyLongformBeat({status:"approved",job_id:"saved",prompt:"saved"}),emptyLongformBeat({prompt:"new"})]});
  const next=reconcileSceneEdits(original,{...original,ltx_resolution:"1080p",beats:original.beats.map(b=>b.status==="draft"?{...b,ltx_resolution:"1080p",seconds:10}:b)});
  const restored=parseLongformQueue(next);
  assert.equal(restored.ltx_resolution,"1080p");assert.equal(restored.beats[1].ltx_resolution,"1080p");assert.equal(restored.beats[1].seconds,10);
  assert.equal(restored.beats[0].job_id,"saved");assert.equal(restored.beats[0].status,"approved");
});
