import { MODAL_VIDEO_ESTIMATE_USD, type GenerateVideoProvider } from "./generate-video-provider";
import { wan30UsdForSeconds } from "./generate-motion-card";
import type { LongformQueue } from "./generate-longform";

export const LONGFORM_RUN_RECIPE = "generate-longform-run";
export const LONGFORM_HEARTBEAT_ID = "generate-longform-worker";
export const ACTIVE_RUN_STATUSES = ["queued", "running", "pausing"];
export type LongformRunState = {
  queue_id: string;
  mode: "render" | "export";
  budget_usd: number;
  reserved_usd: number;
  attempted_beats: string[];
  provider?: GenerateVideoProvider;
};
export type LongformRunView = {
  status: string;
  mode: string;
  budgetUsd: number;
  reservedUsd: number;
  error: string | null;
  updatedAt: string;
};
export const runId = (queueId: string) => `longform-run-${queueId}`;
export function isRunActive(status?: string): boolean {
  return ACTIVE_RUN_STATUSES.includes(status || "");
}
export function remainingRenderEstimate(queue: LongformQueue): number {
  return Math.round(queue.beats.filter(b => b.status === "draft" && b.prompt.trim())
    .reduce((sum, b) => sum + (queue.provider === "spark" ? 0 : queue.provider === "modal" ? MODAL_VIDEO_ESTIMATE_USD : wan30UsdForSeconds(b.seconds, b.resolution)), 0) * 100) / 100;
}
export function reserveBeat(state: LongformRunState, beat: LongformQueue["beats"][number]): LongformRunState {
  if (state.attempted_beats.includes(beat.id)) throw new Error("This clip was already submitted in this run. Review its job before retrying.");
  const reserved = Math.round((state.reserved_usd + (state.provider === "spark" ? 0 : state.provider === "modal" ? MODAL_VIDEO_ESTIMATE_USD : wan30UsdForSeconds(beat.seconds, beat.resolution))) * 100) / 100;
  if (reserved > state.budget_usd + 0.001) throw new Error("The approved render estimate has been reached. Review before starting another run.");
  return { ...state, reserved_usd: reserved, attempted_beats: [...state.attempted_beats, beat.id] };
}
