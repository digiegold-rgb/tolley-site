import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  BEATS_RECIPE,
  addBeat,
  applyLocalBeatPatch,
  approvedBeatJobIds,
  beatFromMotionCard,
  canGenerateBeat,
  canStitchBeats,
  createBeatSaveGate,
  emptyBeat,
  emptyBeatQueue,
  markBeatFromChildJob,
  markBeatGenerating,
  motionCardFromBeat,
  moveBeat,
  parseBeatQueue,
  patchBeat,
  removeBeat,
  setBeatStatus,
  shouldApplyDebouncedBeatSave,
  applyExtractedLastFrame,
  stitchBlockers,
} from "./generate-beats.ts";
import { parseGenerateMotionCard } from "./generate-motion-card.ts";

const STILL = "https://blob.example/generate/lady2.png";

describe("beat queue helpers", () => {
  it("adds, reorders, and removes beats without auto-stitch", () => {
    let q = emptyBeatQueue();
    assert.equal(q.recipe, BEATS_RECIPE);
    q = addBeat(q, { prompt: "walks to the stairs", source_image_url: STILL });
    q = addBeat(q, { prompt: "turns to camera", source_image_url: STILL });
    assert.equal(q.beats.length, 2);
    const first = q.beats[0].id;
    q = moveBeat(q, first, 1);
    assert.equal(q.beats[1].id, first);
    q = removeBeat(q, first);
    assert.equal(q.beats.length, 1);
    assert.equal(q.stitch_job_id, "");
  });

  it("blocks stitch until every beat is approved", () => {
    let q = emptyBeatQueue();
    q = addBeat(q, { prompt: "a", source_image_url: STILL, status: "ready", job_id: "j1" });
    q = addBeat(q, { prompt: "b", source_image_url: STILL, status: "draft" });
    assert.equal(canStitchBeats(q).ok, false);
    assert.match(stitchBlockers(q)[0] || "", /not approved/);
    q = setBeatStatus(q, q.beats[0].id, "approved");
    q = patchBeat(q, q.beats[1].id, { status: "approved", job_id: "j2" });
    assert.equal(canStitchBeats(q).ok, true);
    assert.deepEqual(approvedBeatJobIds(q), ["j1", "j2"]);
  });

  it("round-trips a beat through the motion card (including slow_mo)", () => {
    const card = parseGenerateMotionCard({
      prompt: "soft smile, hair moves",
      source_image_url: STILL,
      slow_mo: true,
    });
    const beat = beatFromMotionCard(card);
    assert.equal(beat.slow_mo, true);
    assert.equal(canGenerateBeat(beat).ok, true);
    const back = motionCardFromBeat(beat);
    assert.equal(back.slow_mo, true);
    assert.equal(back.source_image_url, STILL);
  });

  it("marks generating → ready and does not copy the previous still", () => {
    let q = emptyBeatQueue();
    q = addBeat(q, { prompt: "one", source_image_url: STILL, end_image_url: STILL });
    q = addBeat(q, { prompt: "two", from_prev_last: true });
    q = applyLocalBeatPatch(q, q.beats[1].id, { from_prev_last: true });
    assert.equal(q.beats[1].from_prev_last, true);
    assert.equal(q.beats[1].source_image_url, "");
    const frame = "/api/generate/jobs/child1/image?i=1";
    q = applyExtractedLastFrame(q, q.beats[1].id, frame);
    assert.equal(q.beats[1].source_image_url, frame);
    q = markBeatGenerating(q, q.beats[0].id, "child1");
    assert.equal(q.beats[0].status, "generating");
    q = markBeatFromChildJob(q, "child1", { status: "done" });
    assert.equal(q.beats[0].status, "ready");
    q = markBeatFromChildJob(q, "child1", { status: "failed", error: "boom" });
    assert.equal(q.beats[0].status, "rejected");
    const parsed = parseBeatQueue(q);
    assert.equal(parsed.beats[0].job_id, "child1");
    assert.equal(emptyBeat().status, "draft");
  });

  it("applies prompt patches locally so later keystrokes win (beat 2+)", () => {
    let q = emptyBeatQueue();
    q = addBeat(q, { prompt: "beat one", source_image_url: STILL });
    q = addBeat(q, { prompt: "beat two", source_image_url: STILL });
    const id2 = q.beats[1].id;
    q = applyLocalBeatPatch(q, id2, { prompt: "she t" });
    q = applyLocalBeatPatch(q, id2, { prompt: "she tu" });
    q = applyLocalBeatPatch(q, id2, { prompt: "she turns" });
    assert.equal(q.beats[1].prompt, "she turns");
    assert.equal(q.beats[0].prompt, "beat one");
    const stale = applyLocalBeatPatch(
      parseBeatQueue({ ...q, beats: q.beats.map((b) => (b.id === id2 ? { ...b, prompt: "she t" } : b)) }),
      id2,
      { prompt: "she t" },
    );
    assert.notEqual(stale.beats[1].prompt, q.beats[1].prompt);
  });

  it("keeps spaces in a beat 2 prompt while typing", () => {
    let q = emptyBeatQueue();
    q = addBeat(q, { prompt: "beat one", source_image_url: STILL });
    q = addBeat(q, { prompt: "two", source_image_url: STILL });
    const id2 = q.beats[1].id;
    q = applyLocalBeatPatch(q, id2, { prompt: "she " });
    assert.equal(q.beats[1].prompt, "she ");
    q = applyLocalBeatPatch(q, id2, { prompt: "she walks" });
    assert.equal(q.beats[1].prompt, "she walks");
    q = applyLocalBeatPatch(q, id2, { prompt: "she walks then turns" });
    assert.equal(q.beats[1].prompt, "she walks then turns");
    q = applyLocalBeatPatch(q, id2, { from_prev_last: true });
    q = applyLocalBeatPatch(q, id2, { prompt: "she walks then turns " });
    assert.equal(q.beats[1].prompt, "she walks then turns ");
    assert.equal(q.beats[1].from_prev_last, true);
    assert.equal(q.beats[1].source_image_url, "");
  });

  it("drops late save responses after a newer local edit", () => {
    assert.equal(shouldApplyDebouncedBeatSave(3, 3), true);
    assert.equal(shouldApplyDebouncedBeatSave(4, 3), false);
    const gate = createBeatSaveGate();
    const first = gate.bump();
    assert.equal(gate.shouldApply(first), true);
    const second = gate.bump();
    assert.equal(gate.shouldApply(first), false);
    assert.equal(gate.shouldApply(second), true);
  });
});
