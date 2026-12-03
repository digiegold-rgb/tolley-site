import { prisma } from "@/lib/prisma";
import { notifyTelegram } from "@/lib/budget/notify";
import { maintainPipeline } from "./maintenance";
import { fetchSouthlawReport, importSouthlawReport } from "./southlaw";
import { sheetRows, syncSheet } from "./sheets";
import { hash, PipelineError, terminalStages } from "./policy";
import { json } from "./store";
import { prepareWork } from "./preparation";

export const chicagoDay = (now: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
type Outcome = { status: "completed" | "failed" | "busy"; result?: unknown; error?: string };
async function step(key: string, kind: string, action: () => Promise<unknown>, now: Date): Promise<Outcome> {
  const inserted = await prisma.pipelineAutomationRun.createMany({ data: [{ key, kind, status: "running", startedAt: now }], skipDuplicates: true });
  if (!inserted.count) {
    const old = await prisma.pipelineAutomationRun.findUniqueOrThrow({ where: { key } });
    if (old.status === "completed") return { status: "completed", result: old.result };
    const claimed = await prisma.pipelineAutomationRun.updateMany({ where: { key, OR: [{ status: "failed" }, { status: "running", startedAt: { lt: new Date(now.getTime() - 10 * 60000) } }] }, data: { status: "running", startedAt: now, finishedAt: null } });
    if (!claimed.count) return { status: "busy" };
  }
  try {
    const result = await action();
    await prisma.pipelineAutomationRun.update({ where: { key }, data: { status: "completed", result: json(result), finishedAt: new Date() } });
    return { status: "completed", result };
  } catch (e) {
    const error = e instanceof PipelineError ? e.message : "Step failed; retry on the next scheduled run";
    await prisma.pipelineAutomationRun.update({ where: { key }, data: { status: "failed", result: { error }, finishedAt: new Date() } });
    return { status: "failed", error };
  }
}
export async function briefingData(now = new Date()) {
  const active = { stage: { notIn: terminalStages }, mergedIntoId: null };
  const [opportunities, review, drafts, due, sales, registry, collected, recentRuns] = await Promise.all([
    prisma.leadPipeline.count({ where: active }), prisma.leadPipeline.count({ where: { ...active, verifiedAt: null } }),
    prisma.pipelineTouch.count({ where: { status: "draft", pipeline: active } }),
    prisma.transactionChecklistItem.findMany({ where: { status: "confirmed", pipeline: active, dueAt: { lte: new Date(now.getTime() + 7 * 86400000) } }, select: { id: true, label: true, dueAt: true, pipelineId: true }, orderBy: { dueAt: "asc" }, take: 100 }),
    prisma.leadPipeline.count({ where: { ...active, saleDate: { gte: new Date(`${chicagoDay(now)}T00:00:00Z`), lte: new Date(now.getTime() + 7 * 86400000) } } }),
    prisma.pipelineRegistrySnapshot.findMany({ where: { status: "active" }, select: { registry: true, areas: true, asOf: true }, orderBy: { asOf: "desc" }, take: 40 }),
    prisma.pipelineReceipt.aggregate({ _sum: { amountCents: true } }),
    prisma.pipelineAutomationRun.findMany({ where: { startedAt: { gte: new Date(now.getTime() - 24 * 3600000) } }, orderBy: { startedAt: "desc" }, take: 50 }),
  ]);
  const urgent = due.filter(t => t.dueAt! <= new Date(now.getTime() + 86400000));
  const missingRegistry = ["federal", "missouri"].flatMap(r => ["816", "913"].filter(a => !registry.some(s => s.registry === r && s.areas.includes(a) && s.asOf <= now && now.getTime() - s.asOf.getTime() <= 31 * 86400000)).map(a => `${r} ${a}`));
  const latestRuns = recentRuns.filter((r, i) => recentRuns.findIndex(x => x.kind === r.kind) === i);
  const failures = latestRuns.filter(r => r.status === "failed").map(r => r.kind);
  const stats = { opportunities, awaitingVerification: review, draftsAwaitingApproval: drafts, deadlinesWithin7Days: due.length, urgentDeadlines: urgent.length, salesWithin7Days: sales, missingRegistry, failures, collectedCents: collected._sum.amountCents || 0 };
  const body = [`Foreclosure briefing — ${chicagoDay(now)}`, `${opportunities} active opportunities; ${review} need property/contact verification.`, `${drafts} drafts await your approval.`, `${sales} reported sales within 7 days.`, `${due.length} confirmed deadlines within 7 days; ${urgent.length} due within 24 hours or overdue.`, `Recorded collected revenue: $${(stats.collectedCents / 100).toFixed(2)}.`, ...(missingRegistry.length ? [`Missing/stale registry coverage: ${missingRegistry.join(", ")}.`] : []), ...(failures.length ? [`Automation needs attention: ${failures.join(", ")}.`] : []), "Review: https://www.tolley.io/hq/foreclosure", "Owner outreach requires your exact approval. Registry data alone does not grant consent."].join("\n");
  return { stats, body, urgent };
}
async function deliverBrief(key: string, notify: typeof notifyTelegram) {
  const brief = await prisma.pipelineBriefing.findUniqueOrThrow({ where: { key } });
  // A claim is permanent until reconciled: timeouts must never produce repeat pings.
  const claimed = await prisma.pipelineBriefing.updateMany({ where: { key, delivery: "hq" }, data: { delivery: "sending" } });
  if (!claimed.count) return;
  try {
    const result = await notify(brief.body, { plainText: true });
    await prisma.pipelineBriefing.update({ where: { key }, data: result.ok ? { delivery: "sent", sentAt: new Date() } : { delivery: "delivery_unknown" } });
  } catch { await prisma.pipelineBriefing.update({ where: { key }, data: { delivery: "delivery_unknown" } }); }
}
type Dependencies = { collect?: typeof fetchSouthlawReport; mirror?: typeof syncSheet; notify?: typeof notifyTelegram; prepare?: typeof prepareWork };
export async function runAutomation(now = new Date(), dependencies: Dependencies = {}) {
  const settings = await prisma.pipelineAutomationSettings.upsert({ where: { id: "owner" }, create: { id: "owner" }, update: {} });
  if (settings.paused) return { paused: true };
  const day = chicagoDay(now), hour = now.toISOString().slice(0, 13);
  const results: Record<string, Outcome> = {};
  results.collector = await step(`collector:${day}`, "collector", async () => importSouthlawReport(await (dependencies.collect || fetchSouthlawReport)()), now);
  results.maintenance = await step(`maintenance:${hour}`, "maintenance", () => maintainPipeline(now), now);
  results.preparation = await step(`preparation:${hour}`, "preparation", () => (dependencies.prepare || prepareWork)(), now);
  results.sheets = await step(`sheets:${hour}`, "sheets", async () => {
    const rows = await sheetRows(), fingerprint = hash(rows);
    const previous = await prisma.pipelineAutomationRun.findFirst({ where: { kind: "sheets", status: "completed" }, orderBy: { startedAt: "desc" } });
    if ((previous?.result as { fingerprint?: string } | null)?.fingerprint === fingerprint) return { fingerprint, changed: false, rows: rows.length - 1 };
    return { ...await (dependencies.mirror || syncSheet)("system:foreclosure-automation"), fingerprint, changed: true };
  }, now);
  if (Object.values(results).some(r => r.status === "busy")) return { ok: false, results, busy: true };
  const data = await briefingData(now);
  const morning = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", hour: "2-digit", hourCycle: "h23" }).format(now)) >= 7;
  if (morning) {
    const key = `daily:${day}`;
    await prisma.pipelineBriefing.upsert({ where: { key }, create: { key, kind: "daily", body: data.body, stats: json(data.stats) }, update: {} });
    if (settings.notifications === "telegram") await deliverBrief(key, dependencies.notify || notifyTelegram);
  }
  const urgentKeys: string[] = [];
  for (const t of data.urgent) {
    const key = `urgent:${t.id}:${t.dueAt!.toISOString()}:${day}`;
    const body = `Deadline needs review: ${t.label.slice(0, 200)}\nDue ${t.dueAt!.toISOString()}\nhttps://www.tolley.io/hq/foreclosure\nNo client notification was sent.`;
    await prisma.pipelineBriefing.upsert({ where: { key }, create: { key, kind: "urgent", body, stats: { taskId: t.id, pipelineId: t.pipelineId } }, update: {} });
    urgentKeys.push(key);
  }
  if (settings.notifications === "telegram") {
    const pending = await prisma.pipelineBriefing.findMany({ where: { key: { in: urgentKeys }, delivery: "hq" }, orderBy: { createdAt: "asc" }, take: 5 });
    for (const brief of pending) await deliverBrief(brief.key, dependencies.notify || notifyTelegram);
  }
  return { ok: Object.values(results).every(r => r.status === "completed"), results, briefing: data.stats };
}
export async function automationStatus() {
  const [settings, runs, briefings, imports, registry] = await Promise.all([
    prisma.pipelineAutomationSettings.findUnique({ where: { id: "owner" } }),
    prisma.pipelineAutomationRun.findMany({ orderBy: { startedAt: "desc" }, take: 30 }),
    prisma.pipelineBriefing.findMany({ orderBy: { createdAt: "desc" }, take: 10 }),
    prisma.pipelineImportBatch.findMany({ orderBy: { createdAt: "desc" }, take: 10, select: { id: true, kind: true, fileName: true, status: true, createdAt: true, result: true } }),
    prisma.pipelineRegistrySnapshot.findMany({ orderBy: { createdAt: "desc" }, take: 25, select: { id: true, registry: true, mode: true, areas: true, asOf: true, status: true, expectedRows: true, expectedParts: true, sourceRef: true, fileHash: true, baseId: true, _count: { select: { parts: true } } } }),
  ]);
  return { settings: settings || { paused: false, notifications: "hq" }, runs, briefings, imports, registry, schedule: "Hourly at :15; source collection and owner briefing once per Chicago day", telegramAvailable: Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID) };
}
