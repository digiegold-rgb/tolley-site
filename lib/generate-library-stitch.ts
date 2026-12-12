/**
 * Ordered library stitch: the owner taps clips, then one ffmpeg job joins
 * them in that order. Same Vercel ffmpeg path as Motion stitch, not the
 * Spark GPU worker.
 */

import { STITCH_RECIPE } from "./generate-beats";

export const LIBRARY_STITCH_SOURCE = "library" as const;
export const LIBRARY_STITCH_MAX_CLIPS = 12;
export const LIBRARY_STITCH_RECIPE = STITCH_RECIPE;

export type LibraryClipRef = { jobId: string; index: number };
export type LibraryStitchPhase = "loading" | "joining" | "saving" | "done";

export function libraryClipKey(clip: LibraryClipRef): string {
  return `${clip.jobId}:${clip.index}`;
}

/** Tap adds the clip at the end. Tap again removes it; later numbers shift down. */
export function toggleLibraryClip(order: readonly LibraryClipRef[], clip: LibraryClipRef): LibraryClipRef[] {
  const key = libraryClipKey(clip);
  const at = order.findIndex((item) => libraryClipKey(item) === key);
  if (at >= 0) return order.filter((_, index) => index !== at);
  return [...order, { jobId: clip.jobId, index: clip.index }];
}

/** 1-based stitch position, or null when the clip is not selected. */
export function libraryClipOrder(order: readonly LibraryClipRef[], clip: LibraryClipRef): number | null {
  const at = order.findIndex((item) => libraryClipKey(item) === libraryClipKey(clip));
  return at >= 0 ? at + 1 : null;
}

export function parseLibraryStitchClips(
  input: unknown,
): { ok: true; clips: LibraryClipRef[] } | { ok: false; error: string } {
  const raw =
    input && typeof input === "object" && "clips" in input ? (input as { clips: unknown }).clips : input;
  if (!Array.isArray(raw)) return { ok: false, error: "Choose clips to stitch." };
  if (raw.length < 2) return { ok: false, error: "Select at least two clips to stitch." };
  if (raw.length > LIBRARY_STITCH_MAX_CLIPS) {
    return { ok: false, error: `Select at most ${LIBRARY_STITCH_MAX_CLIPS} clips.` };
  }
  const clips: LibraryClipRef[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== "object") return { ok: false, error: "Each clip needs a job and an output index." };
    const rec = item as { jobId?: unknown; index?: unknown };
    const jobId = typeof rec.jobId === "string" ? rec.jobId.trim() : "";
    const index = typeof rec.index === "number" ? rec.index : Number.NaN;
    if (!jobId || !Number.isInteger(index) || index < 0 || index > 32) {
      return { ok: false, error: "Each clip needs a job and an output index." };
    }
    const key = `${jobId}:${index}`;
    if (seen.has(key)) return { ok: false, error: "A clip can only appear once in the stitch." };
    seen.add(key);
    clips.push({ jobId, index });
  }
  return { ok: true, clips };
}

export function libraryStitchCard(clips: readonly LibraryClipRef[], phase: LibraryStitchPhase, percent: number) {
  return {
    source: LIBRARY_STITCH_SOURCE,
    clips: clips.map((clip) => ({ jobId: clip.jobId, index: clip.index })),
    phase,
    percent: Math.max(0, Math.min(100, Math.round(percent))),
  };
}

export function readLibraryStitchRun(job: {
  status: string;
  recipe?: string;
  card?: unknown;
}): { phase: string; percent: number; count: number } | null {
  if (job.status !== "running" || job.recipe !== LIBRARY_STITCH_RECIPE) return null;
  const card = job.card;
  if (!card || typeof card !== "object" || (card as { source?: unknown }).source !== LIBRARY_STITCH_SOURCE) return null;
  const rec = card as { phase?: unknown; percent?: unknown; clips?: unknown };
  const percent =
    typeof rec.percent === "number" && Number.isFinite(rec.percent) ? Math.max(0, Math.min(100, rec.percent)) : 0;
  const phase = typeof rec.phase === "string" ? rec.phase : "joining";
  const count = Array.isArray(rec.clips) ? rec.clips.length : 0;
  return { phase, percent, count };
}

export function libraryStitchPhaseLabel(phase: string, count: number): string {
  if (phase === "loading") return "Loading the selected clips…";
  if (phase === "saving") return "Saving the stitched video to the library…";
  if (phase === "done") return "Stitched video saved.";
  const n = count > 0 ? count : 2;
  return `Joining ${n} clips…`;
}
