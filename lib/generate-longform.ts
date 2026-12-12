/**
 * Motion 2 / longform — Wan 3.0 I2V segments (5 / 15 / 30s; default 15s)
 * chained by last-frame extract.
 *
 * Honest: a “3 min take” is N beats + ffmpeg last frame → next
 * source_image_url + stitch. Not one native 3-min Wan call.
 *
 * Persisted on a parent GenerateJob (recipe fal-wan-longform) as cardJson.
 * Child clips reuse fal-wan-i2v / flf2v. Stitch reuses fal-wan-stitch.
 * Motion 1 (fal-wan-beats filmstrip) can opt into the same last-frame extract.
 */

import { LTX25_IMAGE_STRENGTH_MIN, LTX25_MODEL, ltxAddonMode, ltxImageStrengthForScene, ltxLoraStrengthForScene, ltxSmoothMotionForScene, storedLtxStrength, type Ltx25AddonMode } from "./generate-ltx25";
import { LTX25_RESOLUTIONS, type Ltx25Resolution } from "./generate-ltx25-presets";
import {
  DEFAULT_MOTION_NEGATIVE,
  MOTION_ASPECTS,
  MOTION_RESOLUTION_DEFAULT,
  MOTION_RESOLUTIONS,
  MOTION_SECONDS_LONGFORM_DEFAULT,
  clampMotionSeconds,
  parseGenerateMotionCard,
  wan30UsdEstimate,
  wan30UsdForSeconds,
  type MotionResolution,
  type GenerateMotionCard,
  type MotionAspect,
} from "./generate-motion-card";
import { videoProvider, MODAL_VIDEO_ESTIMATE_USD, type GenerateVideoProvider } from "./generate-video-provider";
import { needsSpendConfirm, SPEND_CONFIRM_USD } from "./generate-queue-binding";
import { scriptHasLady2Identity, withLady2Identity, withLady2IdentityNote } from "./generate-lady2-refs";
import {
  BEAT_STATUSES,
  STITCH_RECIPE,
  isBeatStatus,
  type BeatStatus,
  type MotionBeat,
} from "./generate-beats";

export const LONGFORM_RECIPE = "fal-wan-longform" as const;
export { STITCH_RECIPE };

export const LONGFORM_TARGET_DEFAULT = 180;
export const LONGFORM_TARGET_MIN = 5;
export const LONGFORM_TARGET_MAX = 1200;
export const LONGFORM_MAX_SCENES = 120;
export const LONGFORM_BEAT_SECONDS = MOTION_SECONDS_LONGFORM_DEFAULT;
export const LONGFORM_CONTINUITY = "last_frame" as const;

export function isLongformRecipe(recipe: string | null | undefined): boolean {
  return recipe === LONGFORM_RECIPE;
}

export type LongformBeat = MotionBeat & {
  ltx_resolution?: Ltx25Resolution;
  /** Setup copied onto this clip when its LTX job was submitted. */
  ltx_addons?: Ltx25AddonMode;
  /** NSFW LoRA strength for the next LTX render of this scene. Absent uses 0.4, or 1.0 if this clip already rendered. */
  ltx_lora_strength?: number;
  /** Image conditioning strength. Absent uses 0.8. */
  ltx_image_strength?: number;
  /** When true, the worker appends the smooth-motion line. Absent means on for a new scene and off for a clip rendered before the flag existed. */
  ltx_smooth_motion?: boolean;
  /** Gated PNG of this clip’s last frame (filled after generate). */
  last_frame_url: string;
};

export type LongformQueue = {
  provider: GenerateVideoProvider;
  video_model?: "wan" | "ltx-2.5-distilled";
  ltx_resolution?: Ltx25Resolution;
  ltx_addons: Ltx25AddonMode;
  recipe: typeof LONGFORM_RECIPE;
  title: string;
  previous_project_id?: string;
  target_seconds: number;
  beat_seconds: number;
  continuity: typeof LONGFORM_CONTINUITY;
  source_image_url: string;
  script: string;
  aspect: MotionAspect;
  end_image_url: string;
  /** Default ON — after a beat is ready, Run remaining / Go kicks the next draft. */
  auto_advance: boolean;
  beats: LongformBeat[];
  stitch_job_id: string;
  stitch_error: string;
  continuity_error: string;
};

export type LongformEstimate = {
  target_seconds: number;
  beat_seconds: number;
  beat_count: number;
  fal_calls: number;
  planned_seconds: number;
  usd_720p: number;
  usd_1080p: number;
  remaining_seconds: number;
  remaining_usd_720p: number;
  needs_confirm: boolean;
  note: string;
};

export function clampTargetSeconds(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return LONGFORM_TARGET_DEFAULT;
  return Math.min(LONGFORM_TARGET_MAX, Math.max(LONGFORM_TARGET_MIN, Math.round(n)));
}

const LTX_PLAN_CLIP_SECONDS = [5, 10, 15, 20] as const;

/** Scene length the Spark/Modal planner must use. Fal plans are not locked to a step. */
export function longformPlanClipSeconds(opts: {
  provider?: string | null;
  videoModel?: string | null;
  beatSeconds?: unknown;
}): number {
  if (opts.provider !== "spark" && opts.provider !== "modal") return 0;
  const beat = Number(opts.beatSeconds);
  if (
    opts.provider === "spark" &&
    opts.videoModel === LTX25_MODEL &&
    (LTX_PLAN_CLIP_SECONDS as readonly number[]).includes(beat)
  ) {
    return beat;
  }
  return 5;
}

export function longformPlanTarget(queue: {
  provider?: string | null;
  video_model?: string | null;
  videoModel?: string | null;
  beat_seconds?: unknown;
  beatSeconds?: unknown;
  target_seconds?: unknown;
  targetSeconds?: unknown;
}): number {
  const clip = longformPlanClipSeconds({
    provider: queue.provider,
    videoModel: queue.video_model ?? queue.videoModel,
    beatSeconds: queue.beat_seconds ?? queue.beatSeconds,
  });
  const raw = queue.target_seconds ?? queue.targetSeconds;
  return clip ? snapLongformPlanTarget(raw, clip) : clampTargetSeconds(raw);
}

/** Nearest whole clip length inside the planner range. A 175s cap with 10s scenes becomes 180s. */
export function snapLongformPlanTarget(targetSeconds: unknown, clipSeconds: number): number {
  const clipped = clampTargetSeconds(targetSeconds);
  if (!Number.isInteger(clipSeconds) || clipSeconds < 2) return clipped;
  const min = clipSeconds;
  const max = Math.floor(LONGFORM_TARGET_MAX / clipSeconds) * clipSeconds;
  const snapped = Math.round(clipped / clipSeconds) * clipSeconds;
  return Math.min(max, Math.max(min, snapped || min));
}

export function beatCountForDuration(
  targetSeconds: number,
  beatSeconds: number = LONGFORM_BEAT_SECONDS,
): number {
  const t = clampTargetSeconds(targetSeconds);
  const b = beatSeconds > 0 ? beatSeconds : LONGFORM_BEAT_SECONDS;
  return Math.max(1, Math.ceil(t / b));
}

export function estimateLongform(opts: {
  targetSeconds?: unknown;
  beatSeconds?: unknown;
  script?: string;
}): LongformEstimate {
  const beatSeconds = clampMotionSeconds(opts.beatSeconds, LONGFORM_BEAT_SECONDS);
  const fromScript = parseScriptLines(opts.script || "").length;
  const fromDuration = beatCountForDuration(clampTargetSeconds(opts.targetSeconds), beatSeconds);
  const beatCount = fromScript > 0 ? Math.max(fromScript, fromDuration) : fromDuration;
  const planned = beatCount * beatSeconds;
  const usd720 = wan30UsdForSeconds(planned, "720p");
  const usd1080 = wan30UsdForSeconds(planned, "1080p");
  return {
    target_seconds: clampTargetSeconds(opts.targetSeconds),
    beat_seconds: beatSeconds,
    beat_count: beatCount,
    fal_calls: beatCount,
    planned_seconds: planned,
    usd_720p: usd720,
    usd_1080p: usd1080,
    remaining_seconds: planned,
    remaining_usd_720p: usd720,
    needs_confirm: needsSpendConfirm(usd720, SPEND_CONFIRM_USD),
    note:
      `${beatCount} Wan 3.0 I2V calls × ${beatSeconds}s ≈ ${planned}s take ` +
      `(~$${usd720.toFixed(2)} @720p / ~$${usd1080.toFixed(2)} @1080p). ` +
      `Not one native ${planned}s Wan job — last-frame chain + stitch. ` +
      `Go = run remaining (sequential), not Beat 1 only.`,
  };
}

export function remainingLongformDrafts(queue: LongformQueue): LongformBeat[] {
  return queue.beats.filter((b) => b.status === "draft");
}

export function remainingLongformSeconds(queue: LongformQueue): number {
  return remainingLongformDrafts(queue).reduce((s, b) => s + b.seconds, 0);
}

export function remainingLongformUsd(
  queue: LongformQueue,
  resolution: MotionResolution = "720p",
): number {
  return queue.provider === "spark" ? 0 : queue.provider === "modal" ? remainingLongformDrafts(queue).length * MODAL_VIDEO_ESTIMATE_USD : wan30UsdForSeconds(remainingLongformSeconds(queue), resolution);
}

export function remainingLongformSpend(queue: LongformQueue): {
  beats: number;
  seconds: number;
  usd: number;
  needs_confirm: boolean;
  message: string;
} {
  const drafts = remainingLongformDrafts(queue);
  const seconds = drafts.reduce((s, b) => s + b.seconds, 0);
  const usd = Math.round(drafts.reduce((n,b)=>n+(queue.provider === "spark" ? 0 : queue.provider === "modal" ? MODAL_VIDEO_ESTIMATE_USD : wan30UsdForSeconds(b.seconds,b.resolution)),0)*100)/100;
  return {
    beats: drafts.length,
    seconds,
    usd,
    needs_confirm: needsSpendConfirm(usd, SPEND_CONFIRM_USD),
    message:
      `About $${usd.toFixed(2)} for ${drafts.length} remaining ${queue.provider === "spark" ? (queue.video_model === "ltx-2.5-distilled" ? "Spark LTX-2.5" : "Spark Wan 2.2") : queue.provider === "modal" ? "Modal Wan 2.2" : "fal Wan 3.0"} beat(s) ` +
      `(${seconds}s at selected resolutions). Continue?`,
  };
}

export function estimateLongformQueue(queue: LongformQueue): LongformEstimate {
  const base = estimateLongform({
    targetSeconds: queue.target_seconds,
    beatSeconds: queue.beat_seconds,
    script: queue.script,
  });
  const remaining = remainingLongformSpend(queue);
  return {
    ...base,
    beat_count: queue.beats.length,
    fal_calls: queue.provider === "fal" ? queue.beats.length : 0,
    planned_seconds: queue.beats.reduce((n,b)=>n+b.seconds,0),
    usd_720p: queue.beats.reduce((n,b)=>n+(queue.provider === "spark" ? 0 : queue.provider === "modal" ? MODAL_VIDEO_ESTIMATE_USD : wan30UsdForSeconds(b.seconds,b.resolution)),0),
    usd_1080p: queue.beats.reduce((n,b)=>n+(queue.provider === "spark" ? 0 : queue.provider === "modal" ? MODAL_VIDEO_ESTIMATE_USD : wan30UsdForSeconds(b.seconds,"1080p")),0),
    remaining_seconds: remaining.seconds,
    remaining_usd_720p: remaining.usd,
    needs_confirm: remaining.needs_confirm,
    note: queue.provider === "spark" ? "Local Spark rendering: $0 cloud render fee. Electricity and local machine time still apply." :
      remaining.beats < base.beat_count
        ? `${base.note} Remaining: ${remaining.beats} drafts ≈ ${remaining.seconds}s (~$${remaining.usd.toFixed(2)} @720p).`
        : base.note,
  };
}

export function parseScriptLines(script: string): string[] {
  return (script || "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("#"));
}

export function newLongformBeatId(): string {
  return `lf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function emptyLongformBeat(partial?: Partial<LongformBeat>): LongformBeat {
  const source = (partial?.source_image_url || "").trim();
  return {
    id: partial?.id || newLongformBeatId(),
    status: isBeatStatus(partial?.status) ? partial.status : "draft",
    prompt: (partial?.prompt || "").trim(),
    negative_prompt: partial?.negative_prompt ?? DEFAULT_MOTION_NEGATIVE,
    source_image_url: source,
    end_image_url: (partial?.end_image_url || "").trim(),
    aspect: (MOTION_ASPECTS as readonly string[]).includes(String(partial?.aspect))
      ? (partial!.aspect as MotionAspect)
      : "9:16",
    seconds: clampMotionSeconds(partial?.seconds, LONGFORM_BEAT_SECONDS),
    resolution: (MOTION_RESOLUTIONS as readonly string[]).includes(String(partial?.resolution))
      ? (partial!.resolution as MotionResolution)
      : MOTION_RESOLUTION_DEFAULT,
    audio: partial?.audio === true,
    seed: Number.isFinite(Number(partial?.seed)) ? Number(partial?.seed) : 0,
    slow_mo: partial?.slow_mo === true,
    from_prev_last: partial?.from_prev_last === true,
    job_id: (partial?.job_id || "").trim(),
    error: (partial?.error || "").trim(),
    ...(partial?.ltx_resolution ? {ltx_resolution:partial.ltx_resolution} : {}),
    ...(partial?.ltx_addons === "off" || partial?.ltx_addons === "both" || partial?.ltx_addons === "encoder" || partial?.ltx_addons === "lora" ? { ltx_addons: partial.ltx_addons } : {}),
    ...(storedLtxStrength(partial?.ltx_lora_strength, 0, 1) !== undefined ? { ltx_lora_strength: storedLtxStrength(partial?.ltx_lora_strength, 0, 1) } : {}),
    ...(storedLtxStrength(partial?.ltx_image_strength, LTX25_IMAGE_STRENGTH_MIN, 1) !== undefined ? { ltx_image_strength: storedLtxStrength(partial?.ltx_image_strength, LTX25_IMAGE_STRENGTH_MIN, 1) } : {}),
    ...(typeof partial?.ltx_smooth_motion === "boolean" ? { ltx_smooth_motion: partial.ltx_smooth_motion } : {}),
    last_frame_url: (partial?.last_frame_url || "").trim(),
  };
}

export function emptyLongformQueue(partial?: Partial<LongformQueue>): LongformQueue {
  return {
    provider: videoProvider(partial?.provider),
    video_model: partial?.video_model === "ltx-2.5-distilled" ? "ltx-2.5-distilled" : "wan",
    recipe: LONGFORM_RECIPE,
    ltx_resolution: partial?.ltx_resolution || "720p",
    ltx_addons: ltxAddonMode(partial?.ltx_addons),
    title: (partial?.title || "").trim() || "Longform take",
    ...(partial?.previous_project_id ? { previous_project_id: partial.previous_project_id.trim() } : {}),
    target_seconds: clampTargetSeconds(partial?.target_seconds ?? LONGFORM_TARGET_DEFAULT),
    beat_seconds: clampMotionSeconds(partial?.beat_seconds, LONGFORM_BEAT_SECONDS),
    continuity: LONGFORM_CONTINUITY,
    source_image_url: (partial?.source_image_url || "").trim(),
    script: typeof partial?.script === "string" ? partial.script : "",
    aspect: (MOTION_ASPECTS as readonly string[]).includes(String(partial?.aspect))
      ? (partial!.aspect as MotionAspect)
      : "9:16",
    end_image_url: (partial?.end_image_url || "").trim(),
    auto_advance: partial?.auto_advance === true,
    beats: Array.isArray(partial?.beats) ? partial.beats.map((b) => emptyLongformBeat(b)) : [],
    stitch_job_id: (partial?.stitch_job_id || "").trim(),
    stitch_error: (partial?.stitch_error || "").trim(),
    continuity_error: (partial?.continuity_error || "").trim(),
  };
}

function asRecord(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
}

export function parseLongformBeat(raw: unknown): LongformBeat {
  const rec = asRecord(raw);
  const beat = emptyLongformBeat({
    ltx_resolution: LTX25_RESOLUTIONS.includes(rec.ltx_resolution as Ltx25Resolution) ? rec.ltx_resolution as Ltx25Resolution : undefined,
    ltx_addons: rec.ltx_addons as Ltx25AddonMode | undefined,
    ltx_lora_strength: rec.ltx_lora_strength as number | undefined,
    ltx_image_strength: rec.ltx_image_strength as number | undefined,
    ltx_smooth_motion: rec.ltx_smooth_motion === true ? true : rec.ltx_smooth_motion === false ? false : undefined,
    id: typeof rec.id === "string" ? rec.id : undefined,
    status: isBeatStatus(rec.status) ? rec.status : "draft",
    prompt: typeof rec.prompt === "string" ? rec.prompt : undefined,
    negative_prompt: typeof rec.negative_prompt === "string" ? rec.negative_prompt : undefined,
    source_image_url: typeof rec.source_image_url === "string" ? rec.source_image_url : undefined,
    end_image_url: typeof rec.end_image_url === "string" ? rec.end_image_url : undefined,
    aspect: rec.aspect as MotionAspect | undefined,
    seconds: rec.seconds as number | undefined,
    resolution: rec.resolution as MotionResolution | undefined,
    audio: rec.audio === true,
    seed: typeof rec.seed === "number" ? rec.seed : Number(rec.seed),
    slow_mo: rec.slow_mo === true,
    from_prev_last: rec.from_prev_last === true || rec.fromPrevLast === true,
    job_id: typeof rec.job_id === "string" ? rec.job_id : typeof rec.jobId === "string" ? rec.jobId : undefined,
    error: typeof rec.error === "string" ? rec.error : undefined,
    last_frame_url:
      typeof rec.last_frame_url === "string"
        ? rec.last_frame_url
        : typeof rec.lastFrameUrl === "string"
          ? rec.lastFrameUrl
          : undefined,
  });
  if (!beat.id) throw new Error("Longform beat needs an id");
  return beat;
}

export function parseLongformQueue(raw: unknown): LongformQueue {
  const rec = asRecord(raw);
  const beatsRaw = Array.isArray(rec.beats) ? rec.beats : [];
  return emptyLongformQueue({
    provider: videoProvider(rec.provider),
    video_model: rec.video_model === "ltx-2.5-distilled" ? "ltx-2.5-distilled" : "wan",
    ltx_resolution: LTX25_RESOLUTIONS.includes(rec.ltx_resolution as Ltx25Resolution) ? rec.ltx_resolution as Ltx25Resolution : undefined,
    ltx_addons: rec.ltx_addons as Ltx25AddonMode | undefined,
    title: typeof rec.title === "string" ? rec.title : undefined,
    previous_project_id: typeof rec.previous_project_id === "string" ? rec.previous_project_id : undefined,
    target_seconds: Number.isFinite(Number(rec.target_seconds ?? rec.targetSeconds))
      ? Number(rec.target_seconds ?? rec.targetSeconds)
      : undefined,
    beat_seconds: Number.isFinite(Number(rec.beat_seconds ?? rec.beatSeconds))
      ? Number(rec.beat_seconds ?? rec.beatSeconds)
      : undefined,
    source_image_url:
      typeof rec.source_image_url === "string"
        ? rec.source_image_url
        : typeof rec.sourceImageUrl === "string"
          ? rec.sourceImageUrl
          : undefined,
    script: typeof rec.script === "string" ? rec.script : undefined,
    aspect: rec.aspect as MotionAspect | undefined,
    end_image_url:
      typeof rec.end_image_url === "string"
        ? rec.end_image_url
        : typeof rec.endImageUrl === "string"
          ? rec.endImageUrl
          : undefined,
    auto_advance: rec.auto_advance === true || rec.autoAdvance === true,
    beats: beatsRaw.map((b) => parseLongformBeat(b)),
    stitch_job_id:
      typeof rec.stitch_job_id === "string"
        ? rec.stitch_job_id
        : typeof rec.stitchJobId === "string"
          ? rec.stitchJobId
          : undefined,
    stitch_error: typeof rec.stitch_error === "string" ? rec.stitch_error : undefined,
    continuity_error: typeof rec.continuity_error === "string" ? rec.continuity_error : undefined,
  });
}

export function cardIsLongformQueue(card: unknown): boolean {
  const rec = asRecord(card);
  return rec.recipe === LONGFORM_RECIPE;
}

export function promptsForPlan(script: string, beatCount: number, fallbackPrompt: string): string[] {
  const lines = parseScriptLines(script);
  // Script lines are the scenes the user wrote. Do not invent extras to fill a target duration.
  if (lines.length) return lines;
  const fallback = fallbackPrompt.trim();
  if (!fallback) return [];
  return Array.from({ length: Math.max(1, beatCount) }, () => fallback);
}

export function longformPromptWordCount(prompt: string): number {
  return prompt.trim().split(/\s+/).filter(Boolean).length;
}

/** Warning only. Blank prompts are refused at generate time instead. */
export function longformShortPromptWarning(opts: {
  prompt: string;
  hasImage?: boolean;
  imageStrength?: number;
}): string | null {
  const words = longformPromptWordCount(opts.prompt);
  if (!opts.prompt.trim() || words >= 15) return null;
  if (opts.hasImage && (opts.imageStrength ?? 0) > 0.75) {
    return "Short prompt + strong photo lock = barely any motion. Describe 3-4 steps in order.";
  }
  return "Short prompt. Describe 3-4 steps in order.";
}

/** A new scene copies scene 1's action and LTX settings. A blank scene 1 stays blank. */
export function newLongformScene(queue: LongformQueue, index: number): LongformBeat {
  const first = queue.beats[0];
  const follow = index > 0 && Boolean(first);
  return emptyLongformBeat({
    seconds: follow ? first!.seconds : queue.beat_seconds,
    ltx_resolution: follow ? first!.ltx_resolution : queue.ltx_resolution,
    aspect: follow ? first!.aspect : queue.aspect,
    audio: follow ? first!.audio : false,
    negative_prompt: follow ? first!.negative_prompt : undefined,
    prompt: "",
    ltx_lora_strength: follow ? first!.ltx_lora_strength : undefined,
    ltx_image_strength: follow ? first!.ltx_image_strength : undefined,
    ltx_smooth_motion: follow ? first!.ltx_smooth_motion : undefined,
    source_image_url: index === 0 ? queue.source_image_url : "",
    from_prev_last: index > 0,
  });
}

export function longformSceneNeedsAction(queue: LongformQueue): string | null {
  for (let i = 0; i < queue.beats.length; i++) {
    const beat = queue.beats[i];
    if (beat.status === "ready" || beat.status === "approved" || beat.status === "generating") continue;
    if (!beat.prompt.trim()) return `Scene ${i + 1} needs an action.`;
    return null;
  }
  return null;
}

export function planLongformQueue(opts: {
  targetSeconds?: unknown;
  beatSeconds?: unknown;
  sourceImageUrl: string;
  script?: string;
  fallbackPrompt?: string;
  aspect?: MotionAspect;
  endImageUrl?: string;
  title?: string;
}): LongformQueue {
  const source = (opts.sourceImageUrl || "").trim();
  const estimate = estimateLongform({
    targetSeconds: opts.targetSeconds,
    beatSeconds: opts.beatSeconds,
    script: opts.script,
  });
  const prompts = promptsForPlan(opts.script || "", estimate.beat_count, opts.fallbackPrompt || "");
  const stamp = scriptHasLady2Identity(opts.script || "");
  const beats = prompts.map((prompt, i) =>
    emptyLongformBeat({
      prompt: stamp ? withLady2Identity(prompt) : prompt,
      source_image_url: i === 0 ? source : "",
      from_prev_last: i > 0,
      aspect: opts.aspect,
      end_image_url: opts.endImageUrl,
      seconds: estimate.beat_seconds,
    }),
  );
  return emptyLongformQueue({
    title: opts.title,
    target_seconds: estimate.target_seconds,
    beat_seconds: estimate.beat_seconds,
    source_image_url: source,
    script: stamp ? withLady2IdentityNote(opts.script || "") : opts.script || "",
    aspect: opts.aspect,
    end_image_url: opts.endImageUrl,
    beats,
  });
}

export function applyLady2LongformStill(queue: LongformQueue, stillUrl: string): LongformQueue {
  const url = stillUrl.trim();
  const script = withLady2IdentityNote(queue.script);
  return {
    ...queue,
    source_image_url: url,
    script,
    beats: queue.beats.map((b, i) => ({
      ...b,
      prompt: withLady2Identity(b.prompt),
      source_image_url: i === 0 ? url : b.source_image_url,
    })),
  };
}

export function motionCardFromLongformBeat(beat: LongformBeat): GenerateMotionCard {
  return parseGenerateMotionCard({
    prompt: beat.prompt,
    negative_prompt: beat.negative_prompt,
    source_image_url: beat.source_image_url,
    end_image_url: beat.end_image_url,
    aspect: beat.aspect,
    seconds: beat.seconds,
    resolution: beat.resolution,
    audio: beat.audio,
    seed: beat.seed,
    slow_mo: beat.slow_mo,
  });
}

export function findLongformBeat(queue: LongformQueue, beatId: string): LongformBeat | null {
  return queue.beats.find((b) => b.id === beatId) || null;
}

export function longformBeatByJobId(queue: LongformQueue, jobId: string): LongformBeat | null {
  return queue.beats.find((b) => b.job_id && b.job_id === jobId) || null;
}

export function patchLongformBeat(
  queue: LongformQueue,
  beatId: string,
  patch: Partial<LongformBeat>,
): LongformQueue {
  const idx = queue.beats.findIndex((b) => b.id === beatId);
  if (idx < 0) throw new Error("Longform beat not found");
  const beats = queue.beats.slice();
  beats[idx] = emptyLongformBeat({ ...beats[idx], ...patch, id: beats[idx].id });
  return { ...queue, beats };
}

export function applyLocalLongformBeatPatch(
  queue: LongformQueue,
  beatId: string,
  patch: Partial<LongformBeat>,
): LongformQueue {
  const idx = queue.beats.findIndex((b) => b.id === beatId);
  if (idx < 0) throw new Error("Longform beat not found");
  const beats = queue.beats.slice();
  beats[idx] = { ...beats[idx], ...patch, id: beats[idx].id };
  return { ...queue, beats };
}

/** A new keep still starts a fresh take of the existing script.
 * Give clips new identities so polling historical jobs cannot restore old errors.
 * Provider jobs remain in the library; this only detaches the editable plan.
 */
export function applyLongformSettings(previous: LongformQueue, next: LongformQueue): LongformQueue {
  const sourceChanged = previous.source_image_url.trim() !== next.source_image_url.trim();
  if (!sourceChanged) return next;
  if (previous.beats.some(b => b.status === "generating")) {
    throw new Error("Wait for the active clip to finish before changing the source or clip duration.");
  }
  return {
    ...next,
    stitch_job_id: "",
    stitch_error: "",
    continuity_error: "",
    beats: next.beats.map((beat, index) => emptyLongformBeat({
      ...beat,
      id: beat.status === "draft" && !beat.job_id && !beat.last_frame_url ? beat.id : undefined,
      status: "draft",
      job_id: "",
      error: "",
      last_frame_url: "",
      ltx_addons: undefined,
      seconds: beat.seconds,
      source_image_url: index === 0
        ? next.source_image_url
        : beat.from_prev_last ? ""
          : sourceChanged && beat.source_image_url === previous.source_image_url
            ? next.source_image_url : beat.source_image_url,
    })),
  };
}

export function setLongformBeatStatus(
  queue: LongformQueue,
  beatId: string,
  status: BeatStatus,
): LongformQueue {
  return patchLongformBeat(queue, beatId, {
    status,
    error: status === "rejected" ? queue.beats.find((b) => b.id === beatId)?.error : "",
  });
}

export function markLongformBeatGenerating(
  queue: LongformQueue,
  beatId: string,
  jobId: string,
): LongformQueue {
  return patchLongformBeat(queue, beatId, { status: "generating", job_id: jobId, error: "" });
}

export function isInFlightJobStatus(status: string | null | undefined): boolean {
  return status === "running" || status === "queued";
}

export function isFalContentPolicyError(error: string | null | undefined): boolean {
  const t = (error || "").toLowerCase();
  return (
    t.includes("content_policy") ||
    t.includes("content policy") ||
    t.includes("content checker") ||
    t.includes("content could not be processed") ||
    (t.includes("422") && (t.includes("flagged") || t.includes("policy") || t.includes("safety")))
  );
}

/** Persist + show fal failures. Policy 422s stay loud — not an idle Generate. */
export function formatLongformFalError(error: string | null | undefined): string {
  const raw = (error || "generation failed").trim() || "generation failed";
  if (!isFalContentPolicyError(raw)) return raw.slice(0, 500);
  if (/fal content policy — clip not delivered/i.test(raw)) return raw.slice(0, 500);
  return `fal content policy — clip not delivered. ${raw}`.slice(0, 500);
}

/** Rejected + error = fal already attempted. Hold Generate until dismiss/retry. */
export function failedHoldLongformBeats(queue: LongformQueue): LongformBeat[] {
  return queue.beats.filter((b) => b.status === "rejected" && Boolean(b.error.trim()));
}

export function motion2GenerateLocked(
  queue: LongformQueue,
  children?: Array<{ id: string; status: string }> | null,
): boolean {
  return inFlightLongformBeats(queue, children).length > 0 || failedHoldLongformBeats(queue).length > 0;
}

export function markLongformBeatFromChildJob(
  queue: LongformQueue,
  jobId: string,
  child: { status: string; error?: string | null },
): LongformQueue {
  const beat = longformBeatByJobId(queue, jobId);
  if (!beat) return queue;
  if (child.status === "done") {
    // A provider completion cannot replace the operator’s saved review decision.
    if (beat.status === "approved" || (beat.status === "rejected" && !beat.error)) return queue;
    return patchLongformBeat(queue, beat.id, { status: "ready", error: "" });
  }
  if (child.status === "failed") {
    return patchLongformBeat(queue, beat.id, {
      status: "rejected",
      error: formatLongformFalError(child.error),
    });
  }
  if (isInFlightJobStatus(child.status)) {
    return patchLongformBeat(queue, beat.id, { status: "generating" });
  }
  return queue;
}

/** Beats the Motion 2 UI must treat as live — generating, or a linked child still queued/running. */
export function inFlightLongformBeats(
  queue: LongformQueue,
  children?: Array<{ id: string; status: string }> | null,
): LongformBeat[] {
  const byId = new Map((children || []).map((c) => [c.id, c]));
  return queue.beats.filter((b) => {
    if (b.status === "generating") return true;
    if (!b.job_id) return false;
    const child = byId.get(b.job_id);
    return Boolean(child && isInFlightJobStatus(child.status));
  });
}

export function longformInFlightChildIds(
  queue: LongformQueue,
  children?: Array<{ id: string; status: string }> | null,
): string[] {
  const ids = new Set<string>();
  for (const beat of inFlightLongformBeats(queue, children)) {
    if (beat.job_id) ids.add(beat.job_id);
  }
  for (const child of children || []) {
    if (isInFlightJobStatus(child.status)) ids.add(child.id);
  }
  return [...ids];
}

export function longformRunningNotice(
  queue: LongformQueue,
  children?: Array<{ id: string; status: string }> | null,
): string | null {
  const beat = inFlightLongformBeats(queue, children)[0];
  if (!beat) return null;
  const child = (children || []).find((c) => c.id === beat.job_id);
  const jobId = beat.job_id || child?.id || "";
  const provider = queue.provider === "spark" ? "Spark" : queue.provider === "modal" ? "Modal" : "fal";
  if (child?.status === "queued" || (!child && beat.status === "generating" && !jobId)) {
    return jobId ? `queued on ${provider}… beat ${jobId}` : `queued on ${provider}…`;
  }
  return jobId ? `${provider} running… beat ${jobId}` : `${provider} running…`;
}

/** Parent fal-wan-longform job: running while any child is in flight, else queued. */
export function longformParentJobStatus(
  queue: LongformQueue,
  children?: Array<{ id: string; status: string }> | null,
): "queued" | "running" {
  return inFlightLongformBeats(queue, children).length ? "running" : "queued";
}

export function longformAlreadyRunningReason(
  queue: LongformQueue,
  beatId: string,
  child?: { id?: string; status?: string } | null,
): string | null {
  const beat = findLongformBeat(queue, beatId);
  if (!beat) return null;
  if (beat.status === "generating") return "Beat is already generating";
  if (child && isInFlightJobStatus(child.status)) return "Beat is already generating";
  return null;
}

export function applyChildJobsToLongformQueue(
  queue: LongformQueue,
  children: Array<{ id: string; status: string; error?: string | null }>,
): LongformQueue {
  let next = queue;
  for (const child of children) {
    next = markLongformBeatFromChildJob(next, child.id, child);
  }
  return next;
}

/**
 * Bind listed GenerateJobs onto a queue: child id on the beat, or card.beat_id
 * + card.queue_id when the beat lost its job_id locally.
 */
export function bindLongformQueueToJobs(
  queue: LongformQueue,
  jobs: Array<{
    id: string;
    status: string;
    error?: string | null;
    card?: unknown;
    recipe?: string;
  }>,
  parentId?: string | null,
): LongformQueue {
  let next = applyChildJobsToLongformQueue(queue, jobs);
  for (const job of jobs) {
    const rec =
      job.card && typeof job.card === "object" && !Array.isArray(job.card)
        ? (job.card as Record<string, unknown>)
        : {};
    const beatId = typeof rec.beat_id === "string" ? rec.beat_id.trim() : "";
    const queueId = typeof rec.queue_id === "string" ? rec.queue_id.trim() : "";
    if (parentId && queueId && queueId !== parentId) continue;
    if (!beatId || !findLongformBeat(next, beatId)) continue;
    const boundBeat = findLongformBeat(next, beatId);
    if (boundBeat?.job_id && boundBeat.job_id !== job.id) continue;
    if (isInFlightJobStatus(job.status)) {
      const beat = findLongformBeat(next, beatId);
      if (beat && (beat.status !== "generating" || beat.job_id !== job.id)) {
        next = markLongformBeatGenerating(next, beatId, job.id);
      }
    } else if (job.status === "done" || job.status === "failed") {
      next = markLongformBeatFromChildJob(
        beatId && !longformBeatByJobId(next, job.id)
          ? patchLongformBeat(next, beatId, { job_id: job.id })
          : next,
        job.id,
        job,
      );
    }
  }
  return next;
}

export function motion2PrimaryBusy(
  stage: string | null | undefined,
  queue: LongformQueue,
  children?: Array<{ id: string; status: string }> | null,
): boolean {
  return Boolean(stage) || inFlightLongformBeats(queue, children).length > 0;
}

/**
 * Wire beat k’s extracted last frame into beat k+1’s source.
 * Motion 1 does the same extract when a beat opts into “previous clip’s last frame”.
 */
export function applyLastFrameToNext(
  queue: LongformQueue,
  beatIndex: number,
  lastFrameUrl: string,
): LongformQueue {
  const url = lastFrameUrl.trim();
  if (!url) return queue;
  const beats = queue.beats.slice();
  if (!beats[beatIndex]) return queue;
  beats[beatIndex] = { ...beats[beatIndex], last_frame_url: url };
  const next = beats[beatIndex + 1];
  if (next && (next.from_prev_last || !next.source_image_url.trim())) {
    beats[beatIndex + 1] = {
      ...next,
      source_image_url: url,
      from_prev_last: true,
    };
  }
  return { ...queue, beats, continuity_error: "" };
}

/**
 * After regenerating beat k: re-chain last frame into k+1 and drop later
 * clips so they must be generated again (opt-in ripple).
 */
export function rippleContinuityAfter(
  queue: LongformQueue,
  beatIndex: number,
  lastFrameUrl: string,
): LongformQueue {
  let next = applyLastFrameToNext(queue, beatIndex, lastFrameUrl);
  const beats = next.beats.slice();
  for (let i = beatIndex + 1; i < beats.length; i++) {
    beats[i] = emptyLongformBeat({
      ...beats[i],
      status: "draft",
      job_id: "",
      last_frame_url: "",
      error: "",
      source_image_url: i === beatIndex + 1 ? lastFrameUrl.trim() : "",
      from_prev_last: true,
    });
  }
  next = { ...next, beats, stitch_job_id: "", stitch_error: "" };
  return next;
}

export function canGenerateLongformBeat(
  queue: LongformQueue,
  beatId: string,
  child?: { id?: string; status?: string } | null,
  opts?: { retry?: boolean },
): { ok: boolean; reason?: string; beat?: LongformBeat; index?: number } {
  const idx = queue.beats.findIndex((b) => b.id === beatId);
  if (idx < 0) return { ok: false, reason: "Beat not found" };
  const beat = queue.beats[idx];
  const already = longformAlreadyRunningReason(queue, beatId, child);
  if (already) return { ok: false, reason: already, beat, index: idx };
  if (beat.status === "rejected" && beat.error.trim() && !opts?.retry) {
    return { ok: false, reason: "Dismiss or retry the failed beat first", beat, index: idx };
  }
  const otherHold = failedHoldLongformBeats(queue).find((b) => b.id !== beatId);
  if (otherHold && !opts?.retry) {
    return { ok: false, reason: "Dismiss or retry the failed beat first", beat, index: idx };
  }
  if (!beat.prompt.trim()) return { ok: false, reason: `Scene ${idx + 1} needs an action.`, beat, index: idx };
  if (idx > 0) {
    const prev = queue.beats[idx - 1];
    const prevOk = prev.status === "ready" || prev.status === "approved";
    if (!beat.source_image_url.trim() && !prev.last_frame_url.trim()) {
      return {
        ok: false,
        reason: prevOk
          ? "Previous beat has no last frame yet — extract failed or is still running"
          : "Generate the previous beat first (last-frame chain)",
        beat,
        index: idx,
      };
    }
  }
  if (!beat.source_image_url.trim() && idx === 0) {
    return { ok: false, reason: "Beat 1 needs the keep still", beat, index: idx };
  }
  return { ok: true, beat, index: idx };
}

export function ensureBeatSourceFromPrev(queue: LongformQueue, beatId: string): LongformQueue {
  const idx = queue.beats.findIndex((b) => b.id === beatId);
  if (idx <= 0) return queue;
  const beat = queue.beats[idx];
  if (beat.source_image_url.trim()) return queue;
  const prev = queue.beats[idx - 1];
  const src = (prev.last_frame_url || "").trim();
  if (!src) return queue;
  return applyLastFrameToNext(queue, idx - 1, src);
}

/**
 * A 200 from generate / generate-next is not success unless a child job
 * started (or it is an explicit dry-run). Prod was returning refused:true
 * because the default negative lists "child" — the client used to ignore that.
 */
export function longformGenerateClientError(body: {
  child?: { id?: string } | null;
  dryRun?: boolean;
  refused?: boolean;
  already_running?: boolean;
  reply?: string;
  error?: string;
  note?: string;
}): string | null {
  if (body.refused) return body.reply || body.error || "Motion 2 refused this prompt.";
  if (body.dryRun) return null;
  if (body.already_running && body.child?.id) return null;
  if (body.child?.id) return null;
  return (
    body.error ||
    body.note ||
    "Motion 2 returned OK but did not start a clip job. Plan beats first, then hit Go."
  );
}

export function nextGeneratableLongformBeat(queue: LongformQueue): LongformBeat | null {
  for (let i = 0; i < queue.beats.length; i++) {
    const b = queue.beats[i];
    if (b.status === "generating") return null;
    if (b.status === "rejected" && b.error.trim()) return null;
    if (b.status === "ready" || b.status === "approved") continue;
    if (!b.prompt.trim()) continue;
    const gate = canGenerateLongformBeat(ensureBeatSourceFromPrev(queue, b.id), b.id);
    if (gate.ok) return gate.beat || b;
    return null;
  }
  return null;
}

/**
 * Go should plan a fresh take when there is nothing left to generate:
 * empty queue, leftover finished queue from a prior visit, or all-draft
 * beats whose Beat 1 still does not match the keep still in the form.
 * Mid-queue (last-frame wait / generating) is left alone.
 */
export function longformNeedsNewPlan(queue: LongformQueue): boolean {
  if (!queue.source_image_url.trim()) return false;
  if (!queue.beats.length) return true;
  if (nextGeneratableLongformBeat(queue)) return false;
  if (queue.beats.some((b) => b.status === "generating")) return false;
  const unfinished = queue.beats.filter((b) => b.status === "draft" || b.status === "rejected");
  if (unfinished.length && unfinished.length === queue.beats.length) {
    const beat1 = queue.beats[0];
    return !beat1.source_image_url.trim() || beat1.source_image_url.trim() !== queue.source_image_url.trim();
  }
  return queue.beats.every((b) => b.status === "ready" || b.status === "approved");
}

export function longformStitchBlockers(queue: LongformQueue): string[] {
  if (queue.beats.length < 1) return ["Plan beats first"];
  const blockers: string[] = [];
  queue.beats.forEach((b, i) => {
    if (b.status !== "approved") blockers.push(`Beat ${i + 1} is ${b.status}, not approved`);
    if (!b.job_id) blockers.push(`Beat ${i + 1} has no clip job`);
  });
  return blockers;
}

export function canStitchLongform(queue: LongformQueue): { ok: boolean; reason?: string } {
  const blockers = longformStitchBlockers(queue);
  if (blockers.length) return { ok: false, reason: blockers[0] };
  return { ok: true };
}

export function approvedLongformJobIds(queue: LongformQueue): string[] {
  return queue.beats.filter((b) => b.status === "approved" && b.job_id).map((b) => b.job_id);
}

export function longformProgress(queue: LongformQueue): {
  ready: number;
  approved: number;
  total: number;
  generating: number;
} {
  return {
    ready: queue.beats.filter((b) => b.status === "ready" || b.status === "approved").length,
    approved: queue.beats.filter((b) => b.status === "approved").length,
    total: queue.beats.length,
    generating: queue.beats.filter((b) => b.status === "generating").length,
  };
}

export { BEAT_STATUSES };
export type { BeatStatus };

/** Detach changed clips and their downstream continuity, retaining historical jobs. */
export function reconcileSceneEdits(previous: LongformQueue, next: LongformQueue): LongformQueue {
  const signature = (b: LongformBeat) => JSON.stringify([b.id,b.prompt,b.seconds,b.audio,b.resolution,b.ltx_resolution,b.source_image_url,b.end_image_url,b.aspect,b.negative_prompt,b.seed,b.slow_mo,b.from_prev_last,b.ltx_lora_strength ?? null,b.ltx_image_strength ?? null,typeof b.ltx_smooth_motion === "boolean" ? b.ltx_smooth_motion : null]);
  const first = next.beats.findIndex((b,i) => !previous.beats[i] || signature(b) !== signature(previous.beats[i]));
  if (first < 0 && next.beats.length === previous.beats.length) return next;
  if (previous.beats.some(b=>b.status === 'generating')) throw new Error('Wait for the active clip before editing scenes.');
  const start = first < 0 ? next.beats.length : first;
  return {...next, stitch_job_id:'',stitch_error:'',continuity_error:'',beats:next.beats.map((b,i)=>i<start?b:({...b,id:b.status==='draft' && !b.job_id && !b.last_frame_url?b.id:newLongformBeatId(),status:'draft' as const,job_id:'',last_frame_url:'',error:'',ltx_addons:undefined,source_image_url:i===0?next.source_image_url:b.from_prev_last?(i===start?next.beats[i-1]?.last_frame_url || '':''):b.source_image_url}))};
}

export type LongformEffectApplyMode = "copy" | "ramp";

export type LongformEffectApply = {
  queue: LongformQueue;
  changed: number;
  summary: string;
};

const LORA_STRENGTH_MAX = 1;
const IMAGE_STRENGTH_MAX = 1;

/** One 10% step from the previous scene, rounded to 3 decimals, then clamped. */
function stepStrength(value: number, min: number, max: number): number {
  const next = Math.round(value * 1.1 * 1000) / 1000;
  return Math.min(max, Math.max(min, next));
}

function formatApplyStrength(value: number): string {
  const rounded = Math.round(value * 1000) / 1000;
  const [whole, fraction = ""] = rounded.toFixed(3).replace(/0+$/, "").split(".");
  const digits = (fraction + "00").slice(0, Math.max(2, fraction.length));
  return `${whole}.${digits}`;
}

function strengthChain(values: number[]): string {
  const text = (list: number[]) => list.map(formatApplyStrength).join(" → ");
  if (values.length <= 5) return text(values);
  return `${text(values.slice(0, 3))} → … → ${formatApplyStrength(values[values.length - 1])}`;
}

function hitCap(values: number[], max: number): boolean {
  return values.some((value, index) => index > 0 && value === max && values[index - 1] < max);
}

type SceneStrengths = { lora: number; image: number; smooth: boolean };

function looksMatch(target: LongformBeat, source: LongformBeat, strengths: SceneStrengths): boolean {
  return target.seconds === source.seconds
    && target.resolution === source.resolution
    && target.ltx_resolution === source.ltx_resolution
    && target.aspect === source.aspect
    && target.audio === source.audio
    && target.slow_mo === source.slow_mo
    && ltxLoraStrengthForScene(target) === strengths.lora
    && ltxImageStrengthForScene(target) === strengths.image
    && ltxSmoothMotionForScene(target) === strengths.smooth;
}

function copySceneLook(target: LongformBeat, source: LongformBeat, strengths: SceneStrengths): LongformBeat {
  const next: LongformBeat = {
    ...target,
    seconds: source.seconds,
    resolution: source.resolution,
    aspect: source.aspect,
    audio: source.audio,
    slow_mo: source.slow_mo,
    ltx_lora_strength: strengths.lora,
    ltx_image_strength: strengths.image,
    ltx_smooth_motion: strengths.smooth,
  };
  if (source.ltx_resolution) next.ltx_resolution = source.ltx_resolution;
  else delete next.ltx_resolution;
  return next;
}

function restoreOptional<K extends "ltx_lora_strength" | "ltx_image_strength" | "ltx_smooth_motion" | "ltx_resolution">(
  beat: LongformBeat,
  key: K,
  value: LongformBeat[K] | undefined,
) {
  if (value === undefined) delete beat[key];
  else beat[key] = value;
}

function restoreSceneLook(current: LongformBeat, previous: LongformBeat): LongformBeat {
  const next: LongformBeat = {
    ...current,
    seconds: previous.seconds,
    resolution: previous.resolution,
    aspect: previous.aspect,
    audio: previous.audio,
    slow_mo: previous.slow_mo,
  };
  restoreOptional(next, "ltx_lora_strength", previous.ltx_lora_strength);
  restoreOptional(next, "ltx_image_strength", previous.ltx_image_strength);
  restoreOptional(next, "ltx_smooth_motion", previous.ltx_smooth_motion);
  restoreOptional(next, "ltx_resolution", previous.ltx_resolution);
  return next;
}

function laterSceneLabel(changed: number, later: number): string {
  const noun = `${later} later scene${later === 1 ? "" : "s"}`;
  return changed === later ? noun : `${changed} of ${noun}`;
}

/**
 * Copy one scene's effect and look settings onto every scene after it.
 * Copies LoRA strength, image strength, smooth motion, slow motion, audio,
 * length, and picture size. Leaves prompts, reference images, and seeds alone.
 * "ramp" raises each later scene's LoRA and image strength 10% from the scene
 * before it, compounding, and clamps at that control's maximum.
 */
export function applyLongformEffectsToRemaining(
  queue: LongformQueue,
  sceneId: string,
  mode: LongformEffectApplyMode,
): LongformEffectApply {
  const index = queue.beats.findIndex((beat) => beat.id === sceneId);
  if (index < 0) return { queue, changed: 0, summary: "That scene is not in this plan." };
  const later = queue.beats.length - index - 1;
  if (later <= 0) return { queue, changed: 0, summary: "No scenes after this one." };
  const source = queue.beats[index];
  let lora = ltxLoraStrengthForScene(source);
  let image = ltxImageStrengthForScene(source);
  const smooth = ltxSmoothMotionForScene(source);
  const loraSteps = [lora];
  const imageSteps = [image];
  let changed = 0;
  const beats = queue.beats.map((beat, beatIndex) => {
    if (beatIndex <= index) return beat;
    if (mode === "ramp") {
      lora = stepStrength(lora, 0, LORA_STRENGTH_MAX);
      image = stepStrength(image, LTX25_IMAGE_STRENGTH_MIN, IMAGE_STRENGTH_MAX);
    }
    loraSteps.push(lora);
    imageSteps.push(image);
    const strengths = { lora, image, smooth };
    if (looksMatch(beat, source, strengths)) return beat;
    changed += 1;
    return copySceneLook(beat, source, strengths);
  });
  const scene = index + 1;
  if (changed === 0) {
    return { queue, changed: 0, summary: `Later scenes already match scene ${scene}'s effect settings.` };
  }
  const reach = laterSceneLabel(changed, later);
  if (mode === "copy") {
    return { queue: { ...queue, beats }, changed, summary: `Copied scene ${scene}'s effect settings to ${reach}.` };
  }
  const caps = [
    hitCap(loraSteps, LORA_STRENGTH_MAX) ? "LoRA stops at 1.00." : "",
    hitCap(imageSteps, IMAGE_STRENGTH_MAX) ? "Image strength stops at 1.00." : "",
  ].filter(Boolean);
  const capNote = caps.length ? ` ${caps.join(" ")}` : "";
  return {
    queue: { ...queue, beats },
    changed,
    summary: `Copied scene ${scene}'s effect settings to ${reach}, +10% strength each scene. LoRA ${strengthChain(loraSteps)}. Image strength ${strengthChain(imageSteps)}.${capNote}`,
  };
}

/** Put effect and look settings back. Matches a scene by id, or by place when a save gave it a new id. */
export function undoLongformEffectApply(current: LongformQueue, snapshot: LongformQueue, sceneId: string): LongformQueue {
  const origin = snapshot.beats.findIndex((beat) => beat.id === sceneId);
  if (origin < 0) return current;
  return {
    ...current,
    beats: current.beats.map((beat, index) => {
      if (index <= origin) return beat;
      const byId = snapshot.beats.find((item) => item.id === beat.id);
      const byIdIndex = byId ? snapshot.beats.indexOf(byId) : -1;
      const byPlace = snapshot.beats[index];
      const previous = byId && byIdIndex > origin
        ? byId
        : byPlace && byPlace.prompt === beat.prompt && byPlace.seed === beat.seed
          ? byPlace
          : undefined;
      return previous ? restoreSceneLook(beat, previous) : beat;
    }),
  };
}
