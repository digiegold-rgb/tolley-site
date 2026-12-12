import { LTX25_RESOLUTIONS, ltxAspectAllowed, ltxDurationAllowed } from "./generate-ltx25-presets";
import { z } from "zod";

export const LTX25_MODEL = "ltx-2.5-distilled";
export const LTX25_MODEL_REVISION = "69ecadd4932572caf956135d41cbcdbd697aa442";
export const LTX25_RECIPES = ["spark-ltx25-t2v", "spark-ltx25-i2v"];
export const LTX25_HEARTBEAT = "generate-ltx25-worker";
export const LTX25_ADDON_MODES = ["off", "both", "encoder", "lora"] as const;
export type Ltx25AddonMode = (typeof LTX25_ADDON_MODES)[number];
export const LTX25_SEED_MAX = 2_147_483_647;
export const LTX25_SEED_DEFAULT = 42;
export const LTX25_SEED_ERROR = "LTX seed must be an integer from 0 to 2147483647.";
export const LTX25_ADDON_OPTIONS: { value: Ltx25AddonMode; label: string }[] = [
  { value: "off", label: "Stock encoder" },
  { value: "both", label: "Abliterated encoder + NSFW LoRA" },
  { value: "encoder", label: "Abliterated encoder only" },
  { value: "lora", label: "NSFW LoRA only" },
];
export const LTX25_ADDON_WORKER_ERROR = "The Spark worker does not have the LTX add-on update yet. Stock encoder jobs still run. Update the Spark worker and wait for it to reconnect before using add-ons.";
/** New studio jobs. A stored job with no strength keeps the old full-strength render. */
export const LTX25_LORA_STRENGTH_DEFAULT = 0.4;
export const LTX25_LORA_STRENGTH_LEGACY = 1;
export const LTX25_LORA_STRENGTH_STEP = 0.05;
export const LTX25_IMAGE_STRENGTH_DEFAULT = 0.8;
export const LTX25_IMAGE_STRENGTH_MIN = 0.5;
export const LTX25_IMAGE_STRENGTH_STEP = 0.05;
export const LTX25_LORA_STRENGTH_ERROR = "NSFW LoRA strength must be a number from 0 to 1.";
export const LTX25_IMAGE_STRENGTH_ERROR = "Image strength must be a number from 0.5 to 1.";
export const LTX25_LORA_PRESETS = [
  { label: "Tease", value: 0.4 },
  { label: "Spicy", value: 0.7 },
  { label: "Full", value: 1 },
] as const;
export const LTX25_SMOOTH_MOTION_SUFFIX = "Slow, smooth movement. Static camera.";
export function isLtx25Recipe(recipe: string) { return LTX25_RECIPES.includes(recipe); }
export function ltxAddonMode(value: unknown): Ltx25AddonMode {
  return value === "both" || value === "encoder" || value === "lora" ? value : "off";
}
export function ltxAddonUsesLora(value: unknown): boolean {
  const mode = ltxAddonMode(value);
  return mode === "lora" || mode === "both";
}
function readStrength(value: unknown): number | "invalid" | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value === "number") return Number.isFinite(value) ? value : "invalid";
  if (typeof value === "string") {
    const text = value.trim();
    if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(text)) return "invalid";
    const parsed = Number(text);
    return Number.isFinite(parsed) ? parsed : "invalid";
  }
  return "invalid";
}
/** Three decimals so a compounded 10% step such as 0.44 → 0.484 survives save and reload. */
function roundStrength(value: number) {
  return Math.round(value * 1000) / 1000;
}
/** Absent stays absent so an older queued job is not given a new default. Numbers clamp into range. */
function optionalClampedStrength(min: number, max: number) {
  return z.preprocess((value) => {
    const read = readStrength(value);
    if (read === undefined) return undefined;
    if (read === "invalid") return value;
    return roundStrength(Math.min(max, Math.max(min, read)));
  }, z.number().min(min).max(max).optional());
}
export function storedLtxStrength(value: unknown, min: number, max: number): number | undefined {
  const read = readStrength(value);
  if (read === undefined || read === "invalid") return undefined;
  return roundStrength(Math.min(max, Math.max(min, read)));
}
export function formatLtxStrength(value: number): string {
  const rounded = roundStrength(value);
  if (Number.isInteger(rounded)) return rounded.toFixed(1);
  return rounded.toFixed(3).replace(/0+$/, "");
}
export function snapLtxStrength(value: number, min: number, max: number, step: number): number {
  const snapped = Math.round(value / step) * step;
  return roundStrength(Math.min(max, Math.max(min, snapped)));
}
export function ltx25AddonLabel(value: unknown): string {
  return LTX25_ADDON_OPTIONS.find((option) => option.value === ltxAddonMode(value))?.label ?? "Stock encoder";
}
export function ltxHeartbeatSupportsAddons(card: unknown): boolean {
  return Boolean(card && typeof card === "object" && (card as { addons?: unknown }).addons === true);
}
export const ltx25CardSchema = z.object({
  prompt: z.string().trim().min(1).max(8000),
  aspect: z.enum(["16:9", "9:16"]).default("9:16"),
  seconds: z.union([z.literal(5), z.literal(10), z.literal(15), z.literal(20)]).default(5),
  resolution: z.enum(LTX25_RESOLUTIONS).default("720p"),
  audio: z.boolean().default(false),
  source_image_url: z.string().default(""),
  end_image_url: z.literal("").default(""),
  slow_mo: z.literal(false).default(false),
  seed: z.number().int().min(0).max(LTX25_SEED_MAX).default(LTX25_SEED_DEFAULT),
  addons: z.enum(LTX25_ADDON_MODES).default("off"),
  /** Omitted on jobs queued before the slider. The worker then uses strength 1.0. */
  lora_strength: optionalClampedStrength(0, 1),
  /** Omitted on older image jobs. The worker then keeps image strength 0.8. */
  image_strength: optionalClampedStrength(LTX25_IMAGE_STRENGTH_MIN, 1),
  /** Omitted or false leaves the prompt unchanged. True asks the worker to append the smooth-motion line. */
  smooth_motion: z.boolean().optional(),
});
export type Ltx25Card = z.infer<typeof ltx25CardSchema>;
/** Seed field text. An empty field becomes 0, matching the other studio seed inputs. Leading zeros are kept as the integer so a field showing 0 can be edited. */
export function ltx25SeedInput(raw: string): number | null {
  const text = raw.trim();
  if (text === "") return 0;
  if (!/^\d+$/.test(text)) return null;
  const seed = Number(text);
  if (!Number.isInteger(seed) || seed > LTX25_SEED_MAX) return null;
  return seed;
}

export function ltx25SubmitCard(value: unknown): { card: Ltx25Card | null; error: string | null } {
  const parsed = ltx25CardSchema.safeParse(value);
  if (!parsed.success) return { card: null, error: ltx25Validation(value) };
  const lineup = ltx25Validation(parsed.data);
  if (lineup) return { card: null, error: lineup };
  return { card: parsed.data, error: null };
}

export const LTX25_LINEUP_ERROR = "That LTX size and length is not offered. Use 720p at 5, 10, 15, or 20 seconds; 1080p at 5 or 10 seconds; or 2K at 5 or 10 seconds.";

export function ltx25Validation(value: unknown): string | null {
  const parsed = ltx25CardSchema.safeParse(value);
  if (parsed.success) {
    if (!ltxDurationAllowed(parsed.data.resolution, parsed.data.seconds)) return LTX25_LINEUP_ERROR;
    if (!ltxAspectAllowed(parsed.data.resolution, parsed.data.aspect)) return "LTX-2.5 needs a portrait or landscape frame.";
    return null;
  }
  if (parsed.error.issues.some((issue) => issue.path[0] === "resolution" || issue.path[0] === "seconds")) return LTX25_LINEUP_ERROR;
  if (parsed.error.issues.some((issue) => issue.path[0] === "addons")) {
    return "LTX add-ons must be stock, the abliterated encoder, the NSFW LoRA, or both together.";
  }
  if (parsed.error.issues.some((issue) => issue.path[0] === "seed")) {
    return LTX25_SEED_ERROR;
  }
  if (parsed.error.issues.some((issue) => issue.path[0] === "lora_strength")) return LTX25_LORA_STRENGTH_ERROR;
  if (parsed.error.issues.some((issue) => issue.path[0] === "image_strength")) return LTX25_IMAGE_STRENGTH_ERROR;
  if (parsed.error.issues.some((issue) => issue.path[0] === "smooth_motion")) return "Smooth motion must be on or off.";
  return "LTX-2.5 needs a prompt, a supported resolution and 5/10/15/20-second duration, portrait or landscape, with no end image or slow motion.";
}

export type LtxSceneControls = {
  ltx_lora_strength?: number;
  ltx_image_strength?: number;
  ltx_smooth_motion?: boolean;
  job_id?: string;
  source_image_url?: string;
  from_prev_last?: boolean;
};

/** Draft scenes use 0.4. A clip already rendered with no stored strength keeps the old 1.0. */
export function ltxLoraStrengthForScene(scene: LtxSceneControls): number {
  if (typeof scene.ltx_lora_strength === "number" && Number.isFinite(scene.ltx_lora_strength)) {
    return roundStrength(Math.min(1, Math.max(0, scene.ltx_lora_strength)));
  }
  return scene.job_id ? LTX25_LORA_STRENGTH_LEGACY : LTX25_LORA_STRENGTH_DEFAULT;
}
export function ltxImageStrengthForScene(scene: LtxSceneControls): number {
  if (typeof scene.ltx_image_strength === "number" && Number.isFinite(scene.ltx_image_strength)) {
    return roundStrength(Math.min(1, Math.max(LTX25_IMAGE_STRENGTH_MIN, scene.ltx_image_strength)));
  }
  return LTX25_IMAGE_STRENGTH_DEFAULT;
}
/** New scenes default on. A clip rendered before this flag existed stays off so a retry does not change its prompt. */
export function ltxSmoothMotionForScene(scene: LtxSceneControls): boolean {
  if (typeof scene.ltx_smooth_motion === "boolean") return scene.ltx_smooth_motion;
  return !scene.job_id;
}
export function ltxSceneHasImage(scene: LtxSceneControls, index: number): boolean {
  if (index <= 0) return true;
  if ((scene.source_image_url || "").trim()) return true;
  return scene.from_prev_last === true;
}
export function ltxRenderOptionsForScene(scene: LtxSceneControls, addons: unknown, index = 0) {
  return {
    smooth_motion: ltxSmoothMotionForScene(scene),
    ...(ltxSceneHasImage(scene, index) ? { image_strength: ltxImageStrengthForScene(scene) } : {}),
    ...(ltxAddonUsesLora(addons) ? { lora_strength: ltxLoraStrengthForScene(scene) } : {}),
  };
}
