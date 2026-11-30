import assert from "node:assert/strict";
import { test } from "node:test";
import { emptyLongformBeat, emptyLongformQueue } from "./generate-longform";
import { remainingRenderEstimate, reserveBeat, type LongformRunState } from "./generate-longform-run-state";

test("budget counts actual resolutions and excludes completed clips", () => {
  const queue = emptyLongformQueue({ beats: [emptyLongformBeat({ seconds: 15, resolution: "720p" }), emptyLongformBeat({ seconds: 15, resolution: "1080p" }), emptyLongformBeat({ status: "ready", seconds: 15 })] });
  assert.equal(remainingRenderEstimate(queue), 4.5);
});
test("persisted reservation stops duplicate submissions and spend overflow", () => {
  const state: LongformRunState = { queue_id: "q", mode: "render", budget_usd: 1.5, reserved_usd: 0, attempted_beats: [] };
  const clip = emptyLongformBeat({ id: "a", seconds: 15 });
  const reserved = reserveBeat(state, clip);
  assert.equal(reserved.reserved_usd, 1.5);
  assert.throws(() => reserveBeat(reserved, clip), /already submitted/);
  assert.throws(() => reserveBeat(reserved, { ...clip, id: "b" }), /estimate has been reached/);
  assert.deepEqual(state.attempted_beats, []);
});
