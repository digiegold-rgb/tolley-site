import { randomUUID } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { PipelineError } from "@/lib/foreclosure/policy";

export const MLS_STOP_UNITS = ["mls-grid-sync.service", "investor-research.service", "listings-video.service", "listings-drain.service"] as const;
export const MLS_STOP_TIMERS = ["mls-grid-sync.timer", "investor-research.timer", "listings-video.timer", "listings-drain.timer"] as const;
export const MLS_START_TIMERS = ["mls-grid-sync.timer", "investor-research.timer"] as const;
const unitSchema = z.object({ active: z.enum(["inactive", "failed", "active", "activating", "deactivating", "unknown"]), enabled: z.string().max(30) }).strict();
export const mlsRuntimeSchema = z.object({
  revision: z.number().int().positive(),
  localPaused: z.boolean(),
  units: z.record(z.string().max(80), unitSchema),
  protocol: z.number().int().min(1).max(2).default(1),
  phase: z.enum(["stopped", "starting", "running", "waiting"]).default("stopped"),
}).strict();
type Control = {
  id: string; paused: boolean; revision: number; reason: string;
  requestedAt: Date; requestedBy: string | null;
  acknowledgedRevision: number | null; acknowledgedAt: Date | null;
  lastSeenAt: Date | null; runtime: z.infer<typeof mlsRuntimeSchema> | null;
  startAuthorizedRevision: number | null;
};

export async function readMlsControl(): Promise<Control> {
  const rows = await prisma.$queryRaw<Control[]>`SELECT id, paused, revision, reason, "requestedAt", "requestedBy", "acknowledgedRevision", "acknowledgedAt", "lastSeenAt", runtime, "startAuthorizedRevision" FROM "MlsGridControl" WHERE id='mls-grid'`;
  if (!rows[0]) throw new PipelineError("MLS control unavailable; access remains blocked", 503);
  return rows[0];
}

export function runtimeStopped(value: z.infer<typeof mlsRuntimeSchema>) {
  return value.localPaused
    && MLS_STOP_UNITS.every(name => ["inactive", "failed"].includes(value.units[name]?.active))
    && MLS_STOP_TIMERS.every(name => value.units[name]?.active === "inactive" && ["disabled", "masked", "not-found"].includes(value.units[name]?.enabled));
}

export function mlsControlView(control: Control, now = Date.now()) {
  const age = control.lastSeenAt ? now - control.lastSeenAt.getTime() : Infinity;
  const connected = age >= 0 && age < 20_000;
  const confirmed = connected && control.acknowledgedRevision === control.revision
    && Boolean(control.runtime && (control.paused ? runtimeStopped(control.runtime) : runtimeRunning(control.runtime)));
  return { paused: control.paused, revision: control.revision, reason: control.reason,
    requestedAt: control.requestedAt, acknowledgedAt: control.acknowledgedAt,
    lastSeenAt: control.lastSeenAt, connected, confirmed,
    canStart: control.paused && confirmed && control.runtime?.protocol === 2,
    status: control.paused ? confirmed ? "stopped" : "pending" : confirmed ? "running"
      : !connected || (control.runtime?.revision === control.revision && control.runtime.phase === "waiting") ? "waiting" : "starting",
  };
}

export async function stopMlsGrid(actor: string, reason = "Admin emergency stop", expectedRevision?: number) {
  return prisma.$transaction(async tx => {
    const rows = await tx.$queryRaw<Control[]>`UPDATE "MlsGridControl" SET paused=true, revision=revision+1,
      reason=${reason}, "requestedAt"=now(), "requestedBy"=${actor}, "acknowledgedRevision"=NULL,
      "acknowledgedAt"=NULL, "startAuthorizedRevision"=NULL WHERE id='mls-grid'
      AND revision=COALESCE(${expectedRevision ?? null}::integer,revision) RETURNING id, paused, revision, reason, "requestedAt", "requestedBy", "acknowledgedRevision", "acknowledgedAt", "lastSeenAt", runtime, "startAuthorizedRevision"`;
    if (!rows[0] && expectedRevision !== undefined) {
      const current = (await tx.$queryRaw<Control[]>`SELECT id, paused, revision, reason, "requestedAt", "requestedBy", "acknowledgedRevision", "acknowledgedAt", "lastSeenAt", runtime, "startAuthorizedRevision" FROM "MlsGridControl" WHERE id='mls-grid'`)[0];
      if (current) return current; // Stale controller failure cannot cancel a newer command.
    }
    if (!rows[0]) throw new PipelineError("MLS control unavailable; stop not recorded", 503);
    await tx.$executeRaw`INSERT INTO "MlsGridControlEvent" (id,revision,actor,reason)
      VALUES (${randomUUID()},${rows[0].revision},${actor},${reason})`;
    return rows[0];
  });
}

export function runtimeRunning(value: z.infer<typeof mlsRuntimeSchema>) {
  return value.protocol === 2 && value.phase === "running" && !value.localPaused
    && MLS_START_TIMERS.every(name => value.units[name]?.active === "active" && value.units[name]?.enabled === "enabled")
    && ["listings-video.timer", "listings-drain.timer"].every(name => value.units[name]?.active === "inactive"
      && ["disabled", "masked", "not-found"].includes(value.units[name]?.enabled));
}

export async function startMlsGrid(actor: string, expectedRevision: number) {
  return prisma.$transaction(async tx => {
    const current = (await tx.$queryRaw<Control[]>`SELECT id, paused, revision, reason, "requestedAt", "requestedBy", "acknowledgedRevision", "acknowledgedAt", "lastSeenAt", runtime, "startAuthorizedRevision" FROM "MlsGridControl" WHERE id='mls-grid' FOR UPDATE`)[0];
    if (!current || current.revision !== expectedRevision || !mlsControlView(current).canStart) {
      throw new PipelineError("A current confirmed stop and connected Spark controller are required. Refresh and try again.", 409);
    }
    const reason = "Admin confirmed MLS Grid access restored and authorized a controlled start";
    const rows = await tx.$queryRaw<Control[]>`UPDATE "MlsGridControl" SET paused=false, revision=revision+1,
      "startAuthorizedRevision"=revision+1, reason=${reason}, "requestedAt"=now(), "requestedBy"=${actor},
      "acknowledgedRevision"=NULL, "acknowledgedAt"=NULL WHERE id='mls-grid' RETURNING id, paused, revision, reason, "requestedAt", "requestedBy", "acknowledgedRevision", "acknowledgedAt", "lastSeenAt", runtime, "startAuthorizedRevision"`;
    await tx.$executeRaw`INSERT INTO "MlsGridControlEvent" (id,revision,actor,reason)
      VALUES (${randomUUID()},${rows[0].revision},${actor},${reason})`;
    return rows[0];
  });
}

export async function acknowledgeMlsStop(value: z.infer<typeof mlsRuntimeSchema>) {
  const stopped = runtimeStopped(value), running = runtimeRunning(value);
  // A late heartbeat cannot acknowledge a newer command. Only the admin authorizes start.
  await prisma.$executeRaw`UPDATE "MlsGridControl" SET "lastSeenAt"=now(), runtime=${JSON.stringify(value)}::jsonb,
    "acknowledgedRevision"=CASE WHEN revision=${value.revision} AND ((paused AND ${stopped}) OR (NOT paused AND ${running})) THEN revision ELSE NULL END,
    "acknowledgedAt"=CASE WHEN revision=${value.revision} AND ((paused AND ${stopped}) OR (NOT paused AND ${running})) THEN now() ELSE NULL END
    WHERE id='mls-grid'`;
}

export async function assertMlsGridRunning(consumer: "controlled" | "legacy" = "controlled") {
  const control = await readMlsControl();
  if (control.paused) throw new PipelineError("MLS Grid is locked by the admin emergency stop", 503);
  if (consumer === "legacy") throw new PipelineError("Legacy MLS sync remains disabled; use the controlled Spark feed", 503);
}
