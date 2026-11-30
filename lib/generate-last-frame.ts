/**
 * Persist the last frame of a finished clip as a gated PNG.
 * Motion 2, Cinema, and Motion 1 share this — the ffmpeg extract itself
 * stays in generate-ffmpeg.ts.
 */

import { extractLastFrame } from "./generate-ffmpeg";
import { gatedJobImagePath } from "./generate-output";
import { readableToBuffer } from "./generate-media";
import { fetchStoredJobImage, persistJobPngBuffers } from "./generate-output-persist";
import { prisma } from "./prisma";

/** PNG parked beside the MP4 at outputUrls[0]. */
export const LAST_FRAME_OUTPUT_INDEX = 1;

export async function extractAndPersistLastFrame(opts: {
  jobId: string;
  storedMp4: string;
  existingUrls: string[];
}): Promise<{ url: string; refs: string[] }> {
  const already = (opts.existingUrls[LAST_FRAME_OUTPUT_INDEX] || "").trim();
  if (already) {
    return { url: gatedJobImagePath(opts.jobId, LAST_FRAME_OUTPUT_INDEX), refs: opts.existingUrls };
  }
  const fetched = await fetchStoredJobImage(opts.jobId, opts.storedMp4);
  const mp4 = await readableToBuffer(fetched.body);
  const png = await extractLastFrame(mp4);
  const refs = await persistJobPngBuffers(opts.jobId, [png], process.env, fetch, LAST_FRAME_OUTPUT_INDEX);
  const frameRef = refs[0];
  if (!frameRef) throw new Error("Last-frame persist returned no ref");
  const urls = opts.existingUrls.slice();
  urls[LAST_FRAME_OUTPUT_INDEX] = frameRef;
  if (!urls[0]) urls[0] = opts.storedMp4;
  await prisma.generateJob.update({
    where: { id: opts.jobId },
    data: { outputUrls: urls },
  });
  return { url: gatedJobImagePath(opts.jobId, LAST_FRAME_OUTPUT_INDEX), refs: urls };
}
