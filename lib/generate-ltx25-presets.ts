export const LTX25_RESOLUTIONS = ["720p", "1080p", "2k"] as const;
export type Ltx25Resolution = typeof LTX25_RESOLUTIONS[number];
export const LTX25_DURATION_OPTIONS = [5, 10, 15, 20] as const;

/** The only resolution and length pairs offered. Anything else is locked out. */
export const LTX25_ALLOWED_DURATIONS: Record<Ltx25Resolution, readonly number[]> = {
  "720p": [5, 10, 15, 20],
  "1080p": [5, 10],
  "2k": [5, 10],
};

export const LTX25_BASE_PROFILE = "720p:5";
export const ltxProfile = (resolution: string, seconds: number) => `${resolution}:${seconds}`;

export function ltxDurationAllowed(resolution: string, seconds: number): boolean {
  const allowed = LTX25_ALLOWED_DURATIONS[resolution as Ltx25Resolution];
  return Boolean(allowed?.includes(seconds));
}

/** 720p, 1080p, and 2K each offer portrait and wide. The size profile does not include the frame. */
export function ltxAspectAllowed(_resolution: string, aspect: string): boolean {
  return aspect === "9:16" || aspect === "16:9";
}

/** Keeps 16:9 when the size changes, including 2K. Anything else becomes portrait. */
export function ltxAspectForResolution(_resolution: string, aspect: string): "9:16" | "16:9" {
  return aspect === "16:9" ? "16:9" : "9:16";
}

/** 2K at any length, 1080p at 10s, and 720p at 15s or 20s. These pause Qwen. */
export function ltx25BigJob(resolution: string, seconds: number): boolean {
  if (!ltxDurationAllowed(resolution, seconds)) return false;
  if (resolution === "2k") return true;
  if (resolution === "1080p" && seconds === 10) return true;
  return resolution === "720p" && (seconds === 15 || seconds === 20);
}

export const ltxResolutionLabel = (resolution: string) =>
  ({ "720p": "720p · native", "1080p": "1080p · native", "2k": "2K · native" }[resolution] || resolution);

export function ltxSceneCard<T extends { resolution?: string; ltx_resolution?: string }>(beat: T) {
  return { ...beat, resolution: beat.ltx_resolution || beat.resolution || "720p" };
}
