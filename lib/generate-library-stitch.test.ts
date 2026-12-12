import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  libraryClipOrder,
  libraryStitchCard,
  libraryStitchPhaseLabel,
  parseLibraryStitchClips,
  readLibraryStitchRun,
  toggleLibraryClip,
  type LibraryClipRef,
} from "./generate-library-stitch.ts";

const clip = (jobId: string, index = 0): LibraryClipRef => ({ jobId, index });

describe("ordered library stitch", () => {
  it("numbers taps and renumbers after a removal", () => {
    let order: LibraryClipRef[] = [];
    order = toggleLibraryClip(order, clip("c"));
    order = toggleLibraryClip(order, clip("a"));
    order = toggleLibraryClip(order, clip("b"));
    assert.deepEqual(order.map((item) => item.jobId), ["c", "a", "b"]);
    assert.equal(libraryClipOrder(order, clip("a")), 2);
    assert.equal(libraryClipOrder(order, clip("missing")), null);
    order = toggleLibraryClip(order, clip("c"));
    assert.deepEqual(order.map((item) => item.jobId), ["a", "b"]);
    assert.equal(libraryClipOrder(order, clip("a")), 1);
    assert.equal(libraryClipOrder(order, clip("b")), 2);
    order = toggleLibraryClip(order, clip("a"));
    order = toggleLibraryClip(order, clip("a"));
    assert.deepEqual(order.map((item) => item.jobId), ["b", "a"]);
  });

  it("rejects fewer than two clips, duplicates, and images of the request shape", () => {
    assert.equal(parseLibraryStitchClips({ clips: [clip("a")] }).ok, false);
    assert.equal(parseLibraryStitchClips({ clips: [clip("a"), clip("a")] }).ok, false);
    assert.equal(parseLibraryStitchClips({ clips: [clip("a"), { jobId: "b", index: -1 }] }).ok, false);
    const parsed = parseLibraryStitchClips({ clips: [clip("b", 0), clip("a", 1)] });
    assert.equal(parsed.ok, true);
    if (parsed.ok) assert.deepEqual(parsed.clips, [clip("b", 0), clip("a", 1)]);
  });

  it("reads in-progress library stitch cards only", () => {
    const card = libraryStitchCard([clip("a"), clip("b")], "joining", 41.2);
    assert.equal(card.percent, 41);
    assert.equal(libraryStitchPhaseLabel("joining", 2), "Joining 2 clips…");
    assert.deepEqual(
      readLibraryStitchRun({ status: "running", recipe: "fal-wan-stitch", card }),
      { phase: "joining", percent: 41, count: 2 },
    );
    assert.equal(readLibraryStitchRun({ status: "done", recipe: "fal-wan-stitch", card }), null);
    assert.equal(readLibraryStitchRun({ status: "running", recipe: "fal-wan-stitch", card: { source: "beats" } }), null);
  });
});
