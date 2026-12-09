import { test } from "node:test";
import assert from "node:assert/strict";
import { ltx25CardSchema, ltx25Validation, isLtx25Recipe } from "./generate-ltx25";
import { emptyLongformQueue, parseLongformQueue, estimateLongformQueue } from "./generate-longform";
import { generateOutputMediaType } from "./generate-output-media";

test("LTX rejects unsupported settings instead of silently altering clips", () => {
  const valid = { prompt: "A boat on water", aspect: "16:9", seconds: 5, audio: true };
  assert.equal(ltx25Validation(valid), null);
  for (const change of [{ seconds: 15 }, { aspect: "auto" }, { end_image_url: "https://example.com/end.png" }, { slow_mo: true }]) {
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
