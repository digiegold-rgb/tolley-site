import { prisma } from "./prisma";
import { SPARK_VIDEO_HEARTBEAT } from "./generate-video-provider";
import { ACTIVE_RUN_STATUSES, LONGFORM_HEARTBEAT_ID, runId, type LongformRunState, type LongformRunView } from "./generate-longform-run-state";

export async function readLongformRun(queueId: string): Promise<LongformRunView | null> {
  const row = await prisma.generateJob.findUnique({ where: { id: runId(queueId) } });
  if (!row) return null;
  const state = row.cardJson as unknown as LongformRunState;
  return { status: row.status, mode: state.mode, budgetUsd: state.budget_usd,
    reservedUsd: state.reserved_usd, error: row.error, updatedAt: row.updatedAt.toISOString() };
}
export async function hasManagedLongformRun(queueId: string): Promise<boolean> {
  return Boolean(await prisma.generateJob.findUnique({ where: { id: runId(queueId) }, select: { id: true } }));
}
export async function activeLongformRun(queueId: string): Promise<boolean> {
  return Boolean(await prisma.generateJob.findFirst({ where: { id: runId(queueId), status: { in: ACTIVE_RUN_STATUSES } }, select: { id: true } }));
}
export async function longformWorkerHealthy(): Promise<boolean> {
  const row = await prisma.generateJob.findUnique({ where: { id: LONGFORM_HEARTBEAT_ID }, select: { updatedAt: true } });
  return Boolean(row && Date.now() - row.updatedAt.getTime() < 300000);
}

export async function sparkVideoWorkerHealthy(): Promise<boolean> {
  const row = await prisma.generateJob.findUnique({ where: { id: SPARK_VIDEO_HEARTBEAT }, select: { updatedAt: true, status: true } });
  return Boolean(row?.status === "done" && Date.now() - row.updatedAt.getTime() < 300000);
}
