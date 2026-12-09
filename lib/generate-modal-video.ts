import { createModalClient, isModalConfigured } from "./generate-modal";
import { parseGatedJobImagePath } from "./generate-output";
import { fetchStoredJobImage, persistJobMp4s } from "./generate-output-persist";
import { readableToBuffer, bufferLooksLikeMp4 } from "./generate-media";
import { lady2SlotFromPath } from "./generate-lady2-refs";
import { fetchConfiguredLady2Ref } from "./generate-lady2-refs-server";
import { prisma } from "./prisma";
import { remuxSlowMo } from "./generate-ffmpeg";
import type { GenerateMotionCard } from "./generate-motion-card";
import { modalVideoValidation, MODAL_VIDEO_RECIPE } from "./generate-video-provider";

export function modalVideoStatus() { return { configured: isModalConfigured(), model: "Wan 2.2 · H100", seconds: 5, resolution: "720p", audio: false }; }

export async function motionSourceBytes(url: string): Promise<Buffer> {
  const lady = lady2SlotFromPath(url);
  if (lady) return readableToBuffer((await fetchConfiguredLady2Ref(lady)).body);
  const gated = parseGatedJobImagePath(url);
  if (gated) {
    const row = await prisma.generateJob.findUnique({ where: { id: gated.jobId } });
    const ref = row?.outputUrls[gated.index];
    if (!ref) throw new Error("Starting image is missing. Existing scenes are unchanged.");
    return readableToBuffer((await fetchStoredJobImage(gated.jobId, ref)).body);
  }
  // Use the same validated HTTPS media fetch used by the still store.
  return readableToBuffer((await fetchStoredJobImage("modal-source", url)).body);
}

export async function spawnModalMotion(card: GenerateMotionCard, jobId: string) {
  const invalid = modalVideoValidation(card);
  if (invalid) throw new Error(invalid);
  const bytes = await motionSourceBytes(card.source_image_url);
  if (!bytes.length || bytes.length > 20 * 1024 * 1024) throw new Error("Starting image must be under 20 MB.");
  const client = await createModalClient();
  const fn = await client.functions.fromName("tolley-generate-video", "render");
  const call = await fn.spawn([], { job_id: jobId, image_bytes: new Uint8Array(bytes), prompt: card.prompt,
    negative_prompt: card.negative_prompt, aspect: card.aspect, seed: card.seed });
  return { callId: call.functionCallId, recipe: MODAL_VIDEO_RECIPE };
}

/** Polling never submits work. Persist bytes before exposing completion. */
export async function collectModalMotion(row: { id: string; modalCallId: string | null; cardJson: unknown }): Promise<
  { pending: true } | { failed: true; error: string } | { done: true; stored: string }
> {
  if (!row.modalCallId) return { failed: true, error: "Modal submission has no receipt. Review before retrying." };
  const client = await createModalClient();
  const call = await client.functionCalls.fromId(row.modalCallId);
  let result: unknown;
  try { result = await call.get({ timeoutMs: 1000 }); }
  catch (err) {
    if (err instanceof Error && err.name === "FunctionTimeoutError") {
      if (err.message.startsWith("Timeout exceeded:")) return { pending: true };
      return { failed: true, error: "Modal reached its execution time limit. Review before retrying." };
    }
    // Execution failures are terminal; network/transport errors remain retryable polls.
    if (err instanceof Error && ["RemoteError", "ExecutionError"].includes(err.name)) return { failed: true, error: err.message.slice(0, 1000) };
    throw err;
  }
  if (!(result instanceof Uint8Array) || !bufferLooksLikeMp4(Buffer.from(result))) return { failed: true, error: "Modal did not return a valid MP4." };
  let bytes: Buffer = Buffer.from(result);
  if ((row.cardJson as { slow_mo?: boolean } | null)?.slow_mo) bytes = Buffer.from(await remuxSlowMo(bytes));
  const [stored] = await persistJobMp4s(row.id, [bytes]);
  if (!stored) throw new Error("Modal clip finished but could not be saved. Retry collection; do not regenerate.");
  return { done: true, stored };
}
