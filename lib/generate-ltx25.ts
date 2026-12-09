import { LTX25_RESOLUTIONS } from "./generate-ltx25-presets";
import { z } from "zod";

export const LTX25_MODEL = "ltx-2.5-distilled";
export const LTX25_MODEL_REVISION = "69ecadd4932572caf956135d41cbcdbd697aa442";
export const LTX25_RECIPES = ["spark-ltx25-t2v", "spark-ltx25-i2v"];
export const LTX25_HEARTBEAT = "generate-ltx25-worker";
export function isLtx25Recipe(recipe: string) { return LTX25_RECIPES.includes(recipe); }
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
});
export type Ltx25Card = z.infer<typeof ltx25CardSchema>;
export function ltx25Validation(value: unknown): string | null {
  return ltx25CardSchema.safeParse(value).success ? null :
    "LTX-2.5 needs a prompt, a supported resolution and 5/10/15/20-second duration, portrait or landscape, with no end image or slow motion.";
}
