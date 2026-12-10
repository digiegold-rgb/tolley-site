import { randomUUID } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { PipelineError } from "@/lib/foreclosure/policy";

export const MLS_STOP_UNITS = ["mls-grid-sync.service", "investor-research.service", "listings-video.service", "listings-drain.service"] as const;
export const MLS_STOP_TIMERS = ["mls-grid-sync.timer", "investor-research.timer", "listings-video.timer", "listings-drain.timer"] as const;
const unitSchema = z.object({ active: z.enum(["inactive", "failed", "active", "activating", "deactivating", "unknown"]), enabled: z.string().max(30) }).strict();
export const mlsRuntimeSchema = z.object({
  revision: z.number().int().positive(),
  localPaused: z.boolean(),
  units: z.record(z.string().max(80), unitSchema),
}).strict();
type Control = {
  id: string; paused: boolean; revision: number; reason: string;
  requestedAt: Date; requestedBy: string | null;
  acknowledgedRevision: number | null; acknowledgedAt: Date | null;
  lastSeenAt: Date | null; runtime: z.infer<typeof mlsRuntimeSchema> | null;
};

export async function readMlsControl(): Promise<Control> {
  const rows = await prisma.$queryRaw<Control[]>`SELECT * FROM "MlsGridControl" WHERE id='mls-grid'`;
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
  const confirmed = control.paused && connected && control.acknowledgedRevision === control.revision
    && Boolean(control.runtime && runtimeStopped(control.runtime));
  return { paused: control.paused, revision: control.revision, reason: control.reason,
    requestedAt: control.requestedAt, acknowledgedAt: control.acknowledgedAt,
    lastSeenAt: control.lastSeenAt, connected, confirmed,
    status: !control.paused ? "enabled" : confirmed ? "stopped" : "pending",
  };
}

export async function stopMlsGrid(actor: string, reason = "Admin emergency stop") {
  return prisma.$transaction(async tx => {
    const rows = await tx.$queryRaw<Control[]>`UPDATE "MlsGridControl" SET paused=true, revision=revision+1,
      reason=${reason}, "requestedAt"=now(), "requestedBy"=${actor}, "acknowledgedRevision"=NULL,
      "acknowledgedAt"=NULL WHERE id='mls-grid' RETURNING *`;
    if (!rows[0]) throw new PipelineError("MLS control unavailable; stop not recorded", 503);
    await tx.$executeRaw`INSERT INTO "MlsGridControlEvent" (id,revision,actor,reason)
      VALUES (${randomUUID()},${rows[0].revision},${actor},${reason})`;
    return rows[0];
  });
}

export async function acknowledgeMlsStop(value: z.infer<typeof mlsRuntimeSchema>) {
  const confirmed = runtimeStopped(value);
  // A late heartbeat cannot acknowledge a newer stop. The controller cannot unlock.
  await prisma.$executeRaw`UPDATE "MlsGridControl" SET "lastSeenAt"=now(), runtime=${JSON.stringify(value)}::jsonb,
    "acknowledgedRevision"=CASE WHEN paused AND revision=${value.revision} AND ${confirmed} THEN revision ELSE NULL END,
    "acknowledgedAt"=CASE WHEN paused AND revision=${value.revision} AND ${confirmed} THEN now() ELSE NULL END
    WHERE id='mls-grid'`;
}

export async function assertMlsGridRunning() {
  const control = await readMlsControl();
  if (control.paused) throw new PipelineError("MLS Grid is locked by the admin emergency stop", 503);
}
