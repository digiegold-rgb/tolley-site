export const LTX25_RESOLUTIONS = ["720p", "1080p", "4k-upscaled", "4k"] as const;
export type Ltx25Resolution = typeof LTX25_RESOLUTIONS[number];
export const LTX25_DURATION_OPTIONS = [5, 10, 15, 20] as const;
export const LTX25_BASE_PROFILE = "720p:5";
export const ltxProfile = (resolution: string, seconds: number) => `${resolution}:${seconds}`;
export const ltxResolutionLabel = (resolution: string) => ({"720p":"720p · native", "1080p":"1080p · native", "4k-upscaled":"4K · upscaled from 1080p", "4k":"4K · native"}[resolution] || resolution);
export function ltxSceneCard<T extends {resolution?: string; ltx_resolution?: string}>(beat:T) {
  return {...beat, resolution:beat.ltx_resolution || beat.resolution || "720p"};
}
