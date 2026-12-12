import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  libraryOutputKind,
  librarySourcePath,
  libraryStillEntries,
  libraryVideoEntries,
  type LibraryListedJob,
} from "./generate-library-view.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const jobs: LibraryListedJob[] = [
  { id: "still", status: "done", recipe: "fal-flux-t2i", output_types: ["image"], output_urls: ["spark:generate-jobs/still/0.png"] },
  { id: "modal", status: "done", recipe: "qwen-image-edit-2511", output_types: ["image"], output_urls: ["spark:generate-jobs/modal/0.png"] },
  { id: "clip", status: "done", recipe: "fal-wan-t2v", output_types: ["video"], output_urls: ["spark:generate-jobs/clip/0.mp4"] },
  {
    id: "motion",
    status: "done",
    recipe: "fal-wan-i2v",
    output_types: ["video", "image"],
    output_urls: ["spark:generate-jobs/motion/0.mp4", "spark:generate-jobs/motion/1.png"],
  },
  { id: "running", status: "running", recipe: "fal-wan-t2v", output_types: ["video"], output_urls: ["spark:generate-jobs/running/0.mp4"] },
  { id: "legacy", status: "done", recipe: "spark-ltx25-t2v", output_urls: ["spark:generate-jobs/legacy/0.png"] },
];

describe("generate library view", () => {
  it("shows finished videos and hides stills without dropping them", () => {
    assert.deepEqual(libraryVideoEntries(jobs).map((entry) => `${entry.job.id}:${entry.index}`), ["clip:0", "motion:0", "legacy:0"]);
    assert.deepEqual(libraryStillEntries(jobs).map((entry) => `${entry.job.id}:${entry.index}`), ["still:0", "modal:0", "motion:1"]);
    assert.equal(libraryOutputKind(jobs[0], 0), "image");
    assert.equal(libraryStillEntries(jobs).length, 3);
    assert.equal(librarySourcePath("still", 0), "/api/generate/jobs/still/image?i=0");
  });

  it("wires the studio library to videos and keeps the image picker", () => {
    const studio = readFileSync(join(root, "app/generate/generate-studio.tsx"), "utf8");
    const library = readFileSync(join(root, "app/generate/library-videos.tsx"), "utf8");
    const route = readFileSync(join(root, "app/api/generate/library/stitch/route.ts"), "utf8");
    assert.match(studio, /LibraryVideos/);
    assert.match(studio, /LibraryStillsPicker/);
    assert.match(studio, /Use as source/);
    assert.doesNotMatch(studio, /function ModalGallery|function EngineGallery|function MotionGallery/);
    assert.match(library, /libraryVideoEntries/);
    assert.match(library, /libraryStillEntries/);
    assert.match(library, /ControlNote/);
    assert.match(library, /gen-library-order/);
    assert.match(library, /gen-library-cmd/);
    assert.doesNotMatch(library, /<p className="gen-control-note">/);
    assert.match(route, /requireGenerateLibrary/);
    assert.match(route, /fitToFirst:\s*true/);
    assert.doesNotMatch(route, /crossfade/);
    assert.doesNotMatch(route, /generate-longform-worker|generate-spark-video/);
  });
});
