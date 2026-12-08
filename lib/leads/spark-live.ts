import { z } from "zod";

export const STALE_AFTER_MS = 120_000;
export type Lane = "queued" | "research" | "review" | "attention";
const value = z.number().finite().nullable().catch(null);
export const vitalsSchema = z.object({
  gpu: z.object({ utilPct: value, tempC: value, powerW: value }).catch({ utilPct: null, tempC: null, powerW: null }),
  mem: z.object({ usedPct: value, freeGb: value }).catch({ usedPct: null, freeGb: null }),
  llm: z.object({ up: z.boolean().catch(false), model: z.string().max(200).catch("Unknown"), running: value, waiting: value }).catch({ up: false, model: "Unknown", running: null, waiting: null }),
  load1: value,
  cores: value,
});
export const stepSchema = z.object({
  status: z.enum(["pending", "running", "success", "failed", "skipped"]),
  source: z.string().optional(), startedAt: z.string().optional(), finishedAt: z.string().optional(),
  durationMs: z.number().finite().nonnegative().optional(),
});
export type Check = { name: string; status: z.infer<typeof stepSchema>["status"]; at: string | null; durationMs: number | null };
export type LiveJob = {
  id: string; kind: "property" | "inquiry"; title: string; subtitle: string; href: string;
  status: string; lane: Lane; phase: string; progress: number | null; updatedAt: string;
  checks: Check[]; result: string; stale: boolean;
};
export function isStale(date: string | null, now = Date.now(), threshold = STALE_AFTER_MS) {
  const time = date ? Date.parse(date) : NaN;
  return !Number.isFinite(time) || time > now + 60_000 || now - time > threshold;
}
export function jobLane(status: string, leaseUntil?: Date | null, attempts = 0, now = Date.now()): Lane {
  if (status === "running" && leaseUntil && leaseUntil.getTime() < now) return "attention";
  if (["queued", "pending"].includes(status)) return attempts >= 3 ? "attention" : "queued";
  if (["running", "processing"].includes(status)) return "research";
  if (["complete", "completed", "done"].includes(status)) return "review";
  return "attention";
}
export function readChecks(raw: unknown): Check[] {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return [];
  return Object.entries(raw).slice(0, 80).flatMap(([name, value]) => {
    const parsed = stepSchema.safeParse(value);
    if (!parsed.success) return [];
    const step = parsed.data;
    const date = step.finishedAt ?? step.startedAt;
    return [{ name: name.slice(0, 100), status: step.status, at: date && Number.isFinite(Date.parse(date)) ? date : null, durationMs: step.durationMs ?? null }];
  });
}
export function progressValue(n: number) { return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : 0; }
export const PHASES: Record<string, string> = {
  initializing: "Preparing the property record", health_check: "Checking source availability",
  research_worker: "Spark is researching sources", local_plugins: "Checking evidence modules",
  aggregating: "Assembling findings", done: "Research finished; owner review is next",
};
export type SparkSnapshot = {
  checkedAt: string; heartbeatAt: string | null; vitals: z.infer<typeof vitalsSchema> | null;
  worker: { state: "online" | "unavailable" | "unconfigured"; activeJobs: number | null };
  jobs: LiveJob[]; limited: boolean;
  sources: { label: string; status: string; observedAt: string | null; href: string }[];
};
