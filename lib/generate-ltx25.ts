import { LTX25_RESOLUTIONS } from "./generate-ltx25-presets";
import { z } from "zod";

export const LTX25_MODEL = "ltx-2.5-distilled";
export const LTX25_MODEL_REVISION = "69ecadd4932572caf956135d41cbcdbd697aa442";
export const LTX25_RECIPES = ["spark-ltx25-t2v", "spark-ltx25-i2v"];
export const LTX25_HEARTBEAT = "generate-ltx25-worker";
export const LTX25_ADDON_MODES = ["off", "both", "encoder", "lora"] as const;
export type Ltx25AddonMode = (typeof LTX25_ADDON_MODES)[number];
export const LTX25_ADDON_OPTIONS: { value: Ltx25AddonMode; label: string }[] = [
  { value: "off", label: "Stock encoder" },
  { value: "both", label: "Abliterated encoder + NSFW LoRA" },
  { value: "encoder", label: "Abliterated encoder only" },
  { value: "lora", label: "NSFW LoRA only" },
];
export const LTX25_ADDON_WORKER_ERROR = "The Spark worker does not have the LTX add-on update yet. Stock encoder jobs still run. Update the Spark worker and wait for it to reconnect before using add-ons.";
export function isLtx25Recipe(recipe: string) { return LTX25_RECIPES.includes(recipe); }
export function ltxAddonMode(value: unknown): Ltx25AddonMode {
  return value === "both" || value === "encoder" || value === "lora" ? value : "off";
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
  seed: z.number().int().min(0).max(2147483647).default(42),
  addons: z.enum(LTX25_ADDON_MODES).default("off"),
});
export type Ltx25Card = z.infer<typeof ltx25CardSchema>;
export function ltx25Validation(value: unknown): string | null {
  const parsed = ltx25CardSchema.safeParse(value);
  if (parsed.success) return null;
  if (parsed.error.issues.some((issue) => issue.path[0] === "addons")) {
    return "LTX add-ons must be stock, the abliterated encoder, the NSFW LoRA, or both together.";
  }
  return "LTX-2.5 needs a prompt, a supported resolution and 5/10/15/20-second duration, portrait or landscape, with no end image or slow motion.";
}
