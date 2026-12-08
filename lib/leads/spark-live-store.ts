import { prisma } from "@/lib/prisma";
import { isStale, jobLane, PHASES, progressValue, readChecks, vitalsSchema, type LiveJob, type SparkSnapshot } from "./spark-live";

async function workerHealth(): Promise<SparkSnapshot["worker"]> {
  const base = process.env.RESEARCH_WORKER_URL;
  if (!base) return { state: "unconfigured", activeJobs: null };
  try {
    const response = await fetch(`${base.replace(/\/$/, "")}/health`, { cache: "no-store", signal: AbortSignal.timeout(3500), redirect: "error" });
    const data = await response.json();
    if (!response.ok || data.status !== "ok" || !Number.isSafeInteger(data.activeJobs) || data.activeJobs < 0) throw new Error("Invalid health response");
    return { state: "online", activeJobs: data.activeJobs };
  } catch { return { state: "unavailable", activeJobs: null }; }
}

export async function sparkSnapshot(userId: string): Promise<SparkSnapshot> {
  const sub = await prisma.leadSubscriber.findUnique({ where: { userId }, select: { id: true } });
  // Shared automated property research plus this owner's requests. Never include another customer's private requests.
  const scope = { OR: [{ requestedBy: userId }, { requestedBy: null }, { requestedBy: { in: ["admin", "system", "cron", "auto-scan", "probate-scan", "distress-scan"] } }] };
  const select = { id: true, status: true, progress: true, currentPhase: true, currentStep: true,
    stepDetails: true, updatedAt: true, stepsCompleted: true, stepsFailed: true,
    listing: { select: { address: true, city: true } }, result: { select: { id: true } } } as const;
  const [heartbeat, active, recent, inquiries, receipts, worker] = await Promise.all([
    prisma.dgxHealth.findUnique({ where: { id: 1 }, select: { payload: true, updatedAt: true } }),
    prisma.dossierJob.findMany({ where: { ...scope, status: { in: ["queued", "running", "processing"] } }, orderBy: { updatedAt: "desc" }, take: 30, select }),
    prisma.dossierJob.findMany({ where: { ...scope, status: { notIn: ["queued", "running", "processing"] } }, orderBy: { updatedAt: "desc" }, take: 30, select }),
    sub ? prisma.leadIntelligenceJob.findMany({ where: { subscriberId: sub.id }, orderBy: { updatedAt: "desc" }, take: 30,
      select: { id: true, leadId: true, status: true, updatedAt: true, attempts: true, leaseUntil: true, lead: { select: { ownerName: true } } } }) : [],
    sub ? prisma.crmActivity.findMany({ where: { subscriberId: sub.id, id: { in: [`mls-sweep:${sub.id}`, `grid-research:${sub.id}`] } }, select: { id: true, metadata: true, createdAt: true } }) : [],
    workerHealth(),
  ]);
  const parsedVitals = heartbeat ? vitalsSchema.safeParse(heartbeat.payload) : null;
  const jobs: LiveJob[] = [...active, ...recent].map(job => {
    const checks = readChecks(job.stepDetails);
    const updatedAt = job.updatedAt.toISOString();
    const lane = jobLane(job.status);
    return {
      id: job.id, kind: "property", title: job.listing.address, subtitle: job.listing.city || "",
      href: `/leads/dossier/${encodeURIComponent(job.id)}`, status: job.status, lane,
      phase: job.currentStep || PHASES[job.currentPhase ?? ""] || (lane === "queued" ? "Waiting for a worker" : "Open the dossier for recorded findings"),
      progress: progressValue(job.progress), updatedAt, checks,
      result: `${job.stepsCompleted.length} checks completed · ${job.stepsFailed.length} failed${job.result ? " · Findings saved" : " · No findings saved yet"}`,
      stale: lane === "research" && isStale(updatedAt, Date.now(), 10 * 60_000),
    };
  });
  for (const job of inquiries) {
    const lane = jobLane(job.status, job.leaseUntil, job.attempts);
    jobs.push({ id: job.id, kind: "inquiry", title: job.lead.ownerName || "Inbound inquiry", subtitle: "Requested lead verification",
      href: `/leads/${encodeURIComponent(job.leadId)}`, status: job.status, lane,
      phase: lane === "research" ? "Checking the inquiry with the verification provider" : lane === "review" ? "Pre-call brief saved; review identity and unknowns" : lane === "queued" ? "Waiting for the next worker run" : "Research needs review in Seller Engine",
      progress: null, updatedAt: job.updatedAt.toISOString(), checks: [], stale: lane === "attention" && job.status === "running",
      result: `${job.attempts} verification attempt${job.attempts === 1 ? "" : "s"}. ${lane === "review" ? "Provider matches still require owner review." : "Individual provider steps are not reported by this worker."}` });
  }
  const sources = receipts.map(receipt => {
    const data = receipt.metadata && typeof receipt.metadata === "object" && !Array.isArray(receipt.metadata) ? receipt.metadata as Record<string, unknown> : {};
    return { label: receipt.id.startsWith("mls-sweep:") ? "Browser MLS sweep" : "MLS Grid research", status: typeof data.status === "string" ? data.status.slice(0, 50) : "unknown",
      observedAt: typeof data.observedAt === "string" && Number.isFinite(Date.parse(data.observedAt)) ? data.observedAt : null, href: "/leads/tools/mls" };
  });
  return { checkedAt: new Date().toISOString(), heartbeatAt: heartbeat?.updatedAt.toISOString() ?? null,
    vitals: parsedVitals?.success ? parsedVitals.data : null, worker, jobs: jobs.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    limited: active.length === 30 || recent.length === 30 || inquiries.length === 30, sources };
}
