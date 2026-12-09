import { test } from "node:test";
import assert from "node:assert/strict";
import { ltx25CardSchema, ltx25Validation, isLtx25Recipe } from "./generate-ltx25";
import { emptyLongformQueue, parseLongformQueue, estimateLongformQueue } from "./generate-longform";
import { generateOutputMediaType } from "./generate-output-media";

test("LTX rejects unsupported settings instead of silently altering clips", () => {
  const valid = { prompt: "A boat on water", aspect: "16:9", seconds: 5, audio: true };
  assert.equal(ltx25Validation(valid), null);
  for (const change of [{ seconds: 7 }, { aspect: "auto" }, { end_image_url: "https://example.com/end.png" }, { slow_mo: true }]) {
    assert.ok(ltx25Validation({ ...valid, ...change }));
  }
  assert.equal(ltx25CardSchema.parse({ prompt: "test" }).audio, false);
  assert.equal(isLtx25Recipe("spark-wan-i2v"), false);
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


test("scene quality survives save/reload and only edits unrendered clips", async () => {
  const {emptyLongformBeat,reconcileSceneEdits}=await import("./generate-longform");
  const original=emptyLongformQueue({provider:"spark",video_model:"ltx-2.5-distilled",beats:[emptyLongformBeat({status:"approved",job_id:"saved",prompt:"saved"}),emptyLongformBeat({prompt:"new"})]});
  const next=reconcileSceneEdits(original,{...original,ltx_resolution:"1080p",beats:original.beats.map(b=>b.status==="draft"?{...b,ltx_resolution:"1080p",seconds:10}:b)});
  const restored=parseLongformQueue(next);
  assert.equal(restored.ltx_resolution,"1080p");assert.equal(restored.beats[1].ltx_resolution,"1080p");assert.equal(restored.beats[1].seconds,10);
  assert.equal(restored.beats[0].job_id,"saved");assert.equal(restored.beats[0].status,"approved");
});
