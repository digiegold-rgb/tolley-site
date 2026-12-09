export type GenerateVideoProvider = "fal" | "modal" | "spark";
export const SPARK_VIDEO_RECIPE = "spark-wan-i2v";
export const SPARK_VIDEO_HEARTBEAT = "generate-spark-video-worker";
export const MODAL_VIDEO_RECIPE = "modal-wan-i2v";
// Planning allowance, not a provider invoice or guaranteed execution cost.
export const MODAL_VIDEO_ESTIMATE_USD = 0.8;
export function videoProvider(value: unknown): GenerateVideoProvider { return value === "spark" ? "spark" : value === "modal" ? "modal" : "fal"; }
export function videoProviderLabel(value: GenerateVideoProvider) { return value === "spark" ? "Spark" : value === "modal" ? "Modal" : "fal"; }
export function sparkVideoValidation(beat: Parameters<typeof modalVideoValidation>[0] & { aspect?: string }): string | null {
  if (beat.aspect && !["9:16", "16:9", "1:1"].includes(beat.aspect)) return "Spark needs an explicit aspect ratio: 9:16, 16:9, or 1:1.";
  return modalVideoValidation(beat)?.replaceAll("Modal", "Spark") ?? null;
}
export function modalVideoValidation(beat: { seconds: number; resolution: string; audio: boolean; end_image_url?: string }): string | null {
  if (beat.seconds !== 5) return "Modal currently renders 5-second scenes. Set new scenes to 5s; existing renders stay saved.";
  if (beat.resolution !== "720p") return "Modal currently supports 720p. Select 720p for new scenes.";
  if (beat.audio) return "Modal Wan renders silent motion. Turn audio off for new scenes or use fal for generated audio.";
  if (beat.end_image_url) return "Modal currently uses a starting image only. Clear the optional end image for new scenes, or use fal.";
  return null;
}
