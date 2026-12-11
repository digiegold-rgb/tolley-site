import assert from "node:assert/strict";
import { test } from "node:test";
import { generateOutputMediaType } from "./generate-output-media";
import { modalVideoValidation, MODAL_VIDEO_ESTIMATE_USD } from "./generate-video-provider";
import { emptyLongformQueue, emptyLongformBeat, parseLongformQueue, applyLongformSettings, reconcileSceneEdits } from "./generate-longform";
import { remainingRenderEstimate, reserveBeat } from "./generate-longform-run-state";

test("mixed video and last-frame outputs retain their own media types behind gated URLs", () => {
  for (const recipe of ["fal-wan-i2v", "fal-kling-elements", "fal-seedance-ref", "modal-wan-i2v", "spark-wan-i2v"]) {
    assert.equal(generateOutputMediaType("spark:generate-jobs/clip/0.mp4", recipe, 0), "video");
    assert.equal(generateOutputMediaType("spark:generate-jobs/clip/1.png", recipe, 1), "image");
  }
  assert.equal(generateOutputMediaType("spark:generate-jobs/old/0.png", "fal-wan-i2v", 0), "video");
  assert.equal(generateOutputMediaType("spark:generate-jobs/still/0.png", "qwen-image-edit-2511", 0), "image");
});

test("switching provider preserves every saved take and approval, and old queues keep fal", () => {
  const before = emptyLongformQueue({ source_image_url: "https://example.com/still.png", stitch_job_id: "existing-export",
    beats: [emptyLongformBeat({ status: "approved", job_id: "saved-fal", last_frame_url: "/api/generate/jobs/saved-fal/image?i=1" }), emptyLongformBeat({ seconds: 5, prompt: "She walks to the stairs and looks back." })] });
  const next = reconcileSceneEdits(before, applyLongformSettings(before, parseLongformQueue({ ...before, provider: "modal" })));
  assert.deepEqual(next.beats, before.beats);
  assert.equal(next.stitch_job_id, "existing-export");
  assert.equal(next.provider, "modal");
  assert.equal(parseLongformQueue({ ...before, provider: undefined }).provider, "fal");
  assert.equal(remainingRenderEstimate(next), MODAL_VIDEO_ESTIMATE_USD);
  const state = { queue_id: "project", provider: "modal" as const, mode: "render" as const, budget_usd: .8, reserved_usd: 0, attempted_beats: [] };
  const reserved = reserveBeat(state, next.beats[1]);
  assert.equal(reserved.reserved_usd, .8);
  assert.throws(() => reserveBeat(reserved, next.beats[1]), /already submitted/);
  assert.throws(() => reserveBeat({ ...state, budget_usd: .5 }, next.beats[1]), /estimate has been reached/);
});

test("unsupported Modal requests are rejected instead of silently shortening or muting scenes", () => {
  const beat = { seconds: 5, resolution: "720p", audio: false };
  assert.equal(modalVideoValidation(beat), null);
  assert.match(modalVideoValidation({ ...beat, seconds: 15 })!, /5-second/);
  assert.match(modalVideoValidation({ ...beat, audio: true })!, /silent/);
  assert.match(modalVideoValidation({ ...beat, resolution: "1080p" })!, /720p/);
  assert.match(modalVideoValidation({ ...beat, end_image_url: "https://example.com/end.png" })!, /starting image only/);
});

test("Spark selection keeps saved clips, costs zero cloud fees, and does not default to fal", async () => {
  const { sparkVideoValidation, videoProvider } = await import('./generate-video-provider');
  const { estimateLongformQueue } = await import('./generate-longform');
  const queue = emptyLongformQueue({ provider: 'spark', beats: [emptyLongformBeat({seconds:5}), emptyLongformBeat({status:'approved',job_id:'saved-fal'})] });
  assert.equal(videoProvider('spark'),'spark');
  assert.equal(parseLongformQueue(queue).provider,'spark');
  assert.equal(remainingRenderEstimate(queue),0);
  assert.equal(estimateLongformQueue(queue).fal_calls,0);
  assert.equal(estimateLongformQueue(queue).usd_720p,0);
  const next = reconcileSceneEdits(queue,applyLongformSettings(queue,parseLongformQueue({...queue,provider:'modal'})));
  assert.deepEqual(next.beats,queue.beats);
  assert.equal(reserveBeat({queue_id:'spark',provider:'spark',mode:'render',budget_usd:0,reserved_usd:0,attempted_beats:[]},queue.beats[0]).reserved_usd,0);
  assert.equal(sparkVideoValidation(queue.beats[0]),null);
  assert.match(sparkVideoValidation({...queue.beats[0],seconds:15})!,/Spark.*5-second/);
  assert.match(sparkVideoValidation({...queue.beats[0],audio:true})!,/silent/);
  assert.match(sparkVideoValidation({...queue.beats[0],aspect:'auto'})!,/explicit aspect ratio/);
});
