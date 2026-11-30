import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { applyLady2CinemaPack, loadEstateProofTemplate } from "./generate-cinema.ts";
import { applyLady2LongformStill, emptyLongformQueue, planLongformQueue } from "./generate-longform.ts";
import { isAllowedMotionStillUrl } from "./generate-motion-card.ts";
import {
  LADY2_IDENTITY_SENTENCE,
  lady2PackImageUrls,
  lady2RefManifest,
  lady2SlotFromPath,
  parseLady2RefLocation,
  withLady2Identity,
} from "./generate-lady2-refs.ts";

const ENV = {
  GENERATE_LADY2_REF_ESTATE_FRONT: "spark:refs/pack/estate-a/front.png",
  GENERATE_LADY2_REF_BUST: "blob:generate/identity/lady2/bust.png",
  GENERATE_LADY2_REF_IDENTITY_FRONT: "spark:generate-jobs/job_abc/0.png",
};

describe("Lady 2 ref config", () => {
  it("rejects public URLs and accepts spark refs and private blob pathnames", () => {
    assert.deepEqual(parseLady2RefLocation("https://blob.example/front.png"), {
      error: "public or remote https URLs are not accepted",
    });
    assert.deepEqual(parseLady2RefLocation("spark:refs/pack/estate-a/front.png"), {
      kind: "spark-ref",
      relative: "pack/estate-a/front.png",
    });
    assert.deepEqual(parseLady2RefLocation("blob:generate/identity/lady2/bust.png"), {
      kind: "blob",
      pathname: "generate/identity/lady2/bust.png",
    });
    assert.equal(parseLady2RefLocation("spark:refs/../secret.png").kind, undefined);
    assert.equal("error" in parseLady2RefLocation("spark:refs/../secret.png"), true);
    const job = parseLady2RefLocation("spark:generate-jobs/job_abc/0.png");
    assert.equal("kind" in job && job.kind, "spark-job");
  });

  it("reports missing env instead of inventing URLs", () => {
    const empty = lady2RefManifest({});
    assert.equal(empty.configured, false);
    assert.deepEqual(empty.image_urls, []);
    assert.equal(empty.still_url, "");
    assert.ok(empty.missing.includes("GENERATE_LADY2_REF_ESTATE_FRONT"));
    assert.match(empty.help, /spark:refs/);
    assert.match(empty.help, /Public https:\/\/ URLs are rejected/);
    const bad = lady2RefManifest({
      ...ENV,
      GENERATE_LADY2_REF_BUST: "https://public.blob.vercel-storage.com/bust.png",
    });
    assert.equal(bad.configured, false);
    assert.match(bad.invalid.join(" "), /https URLs are not accepted/);
  });

  it("serves gated paths only when every slot is a private ref", () => {
    const ready = lady2RefManifest(ENV);
    assert.equal(ready.configured, true);
    assert.deepEqual(ready.image_urls, lady2PackImageUrls());
    assert.equal(ready.still_url, "/api/generate/refs/lady2/estate-front");
    assert.equal(lady2SlotFromPath(ready.still_url), "estate-front");
    assert.equal(ready.image_urls.some((u) => u.includes("spark:") || u.includes("blob:") || u.startsWith("http")), false);
    assert.equal(isAllowedMotionStillUrl(ready.still_url), true);
  });

  it("bakes the identity rules into cinema prompts and the Motion 2 still", () => {
    const urls = lady2PackImageUrls();
    const cinema = applyLady2CinemaPack(loadEstateProofTemplate(), urls);
    assert.deepEqual(cinema.image_urls, urls);
    assert.match(cinema.beats[0].prompt, /mole only on her LEFT cheek/);
    assert.match(cinema.beats[7].prompt, /warm tan/);
    assert.match(cinema.beats[0].prompt, /@Image1/);
    assert.match(cinema.script, /# .*no heavy freckles/);
    const again = applyLady2CinemaPack(cinema, urls);
    assert.equal(again.beats[0].prompt.split("mole only").length - 1, 1);
    const motion = applyLady2LongformStill(emptyLongformQueue({ script: "she turns" }), urls[0]);
    assert.equal(motion.source_image_url, urls[0]);
    assert.match(motion.script, /# .*estate-still face/);
    const planned = planLongformQueue({
      sourceImageUrl: urls[0],
      script: motion.script,
      targetSeconds: 15,
      beatSeconds: 15,
    });
    assert.match(planned.beats[0].prompt, new RegExp(LADY2_IDENTITY_SENTENCE.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    assert.equal(withLady2Identity(withLady2Identity("hold")), `hold ${LADY2_IDENTITY_SENTENCE}`);
  });
});
