import { LTX25_RECIPES } from "./generate-ltx25";
import { randomInt } from "node:crypto";
import { prisma } from "./prisma";
import { motionSourceBytes } from "./generate-modal-video";
import { parseGenerateMotionCard } from "./generate-motion-card";
import { persistJobMp4s } from "./generate-output-persist";
import { bufferLooksLikeMp4 } from "./generate-media";
import { remuxSlowMo } from "./generate-ffmpeg";
import { syncLongformFromChild } from "./generate-longform-advance";
import { withLongformLock } from "./generate-longform-lock";
import { SPARK_VIDEO_RECIPE, SPARK_VIDEO_HEARTBEAT, sparkVideoValidation } from "./generate-video-provider";
import { sparkVideoWorkflow } from "./generate-spark-workflow";

// Only the on-machine worker calls this module. No public ComfyUI endpoint.
const base = "http://127.0.0.1:8190";
async function comfy(path: string, init?: RequestInit) {
  const response = await fetch(base + path, { ...init, signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`Local renderer returned HTTP ${response.status}: ${(await response.text()).slice(0, 300)}`);
  return response;
}
const production = {
  async healthy() {
    const stats = await (await comfy("/system_stats")).json();
    return stats.devices?.some((d: { type: string }) => d.type === "cuda") === true;
  },
  async busy() {
    const q = await (await comfy("/queue")).json();
    return Boolean(q.queue_running?.length || q.queue_pending?.length);
  },
  async submit(row: { id: string; cardJson: unknown }) {
    const card = parseGenerateMotionCard(row.cardJson);
    const invalid = sparkVideoValidation(card);
    if (invalid) throw new Error(invalid);
    const bytes = await motionSourceBytes(card.source_image_url);
    if (!bytes.length || bytes.length > 20 * 1024 * 1024) throw new Error("Starting image must be under 20 MB.");
    const form = new FormData();
    form.append("image", new Blob([new Uint8Array(bytes)]), `generate-${row.id}.png`);
    const upload = await (await comfy("/upload/image", { method: "POST", body: form })).json();
    const workflow = sparkVideoWorkflow({ image: upload.name, prompt: card.prompt, negative_prompt: card.negative_prompt,
      aspect: card.aspect, seed: card.seed || randomInt(1, 2147483647), prefix: `generate-${row.id}` });
    const result = await (await comfy("/prompt", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prompt: workflow, client_id: row.id }) })).json();
    if (typeof result.prompt_id !== "string" || !result.prompt_id) throw new Error("Local submission returned no receipt. Review before retrying.");
    return result.prompt_id as string;
  },
  async collect(row: { id: string; modalCallId: string | null; cardJson: unknown }): Promise<{ pending: true } | { failed: true; error: string } | { done: true; stored: string }> {
    if (!row.modalCallId) return { failed: true, error: "Local submission has no receipt. Review before retrying." };
    const history = await (await comfy(`/history/${encodeURIComponent(row.modalCallId)}`)).json();
    const item = history[row.modalCallId];
    if (!item) {
      const q = await (await comfy("/queue")).json();
      if ([...(q.queue_running || []), ...(q.queue_pending || [])].some(entry => entry[1] === row.modalCallId)) return { pending: true };
      return { failed: true, error: "Spark no longer has this render receipt. Check local outputs before retrying; it will not be submitted again automatically." };
    }
    if (item.status?.status_str === "error") return { failed: true, error: "The local Wan render failed. Review the Spark log before retrying." };
    if (!item.status?.completed) return { pending: true };
    for (const output of Object.values(item.outputs || {}) as Array<{ gifs?: Array<{ filename: string; subfolder?: string; type?: string }>; videos?: Array<{ filename: string; subfolder?: string; type?: string }> }>) {
      const file = [...(output.videos || []), ...(output.gifs || [])].find(f => f.filename.endsWith(".mp4"));
      if (!file) continue;
      const query = new URLSearchParams({ filename: file.filename, subfolder: file.subfolder || "", type: "output" });
      let bytes: Buffer = Buffer.from(await (await comfy(`/view?${query}`)).arrayBuffer());
      if (!bufferLooksLikeMp4(bytes)) throw new Error("Spark output is not a valid MP4.");
      if ((row.cardJson as { slow_mo?: boolean })?.slow_mo) bytes = Buffer.from(await remuxSlowMo(bytes));
      const [stored] = await persistJobMp4s(row.id, [bytes]);
      if (!stored) throw new Error("Local clip finished but could not be saved. Retry collection, not generation.");
      return { done: true, stored };
    }
    return { failed: true, error: "Local render finished without an MP4." };
  },
  sync: syncLongformFromChild,
};

/** One local GPU submission at a time. Interrupted submissions never replay. */
export async function tickSparkVideoJobs(overrides: Partial<typeof production> = {}) {
  const deps = { ...production, ...overrides };
  let healthy = false;
  try { healthy = await deps.healthy(); } catch { /* Keep the readiness signal honest. */ }
  await prisma.generateJob.upsert({ where: { id: SPARK_VIDEO_HEARTBEAT },
    create: { id: SPARK_VIDEO_HEARTBEAT, recipe: SPARK_VIDEO_HEARTBEAT, backend: "spark", createdBy: "system", status: healthy ? "done" : "failed", cardJson: {} },
    update: { status: healthy ? "done" : "failed", cardJson: { checkedAt: new Date().toISOString() } } });
  if (!healthy) return;
  await withLongformLock("spark-video-gpu", async () => {
    const running = await prisma.generateJob.findMany({ where: { recipe: SPARK_VIDEO_RECIPE, status: "running" }, orderBy: { createdAt: "asc" } });
    for (const row of running) {
      // A crashed submit may still be executing. No receipt means human review.
      const result = await deps.collect(row);
      if ("pending" in result) continue;
      const child = await prisma.generateJob.update({ where: { id: row.id }, data: "done" in result
        ? { status: "done", outputUrls: [result.stored], error: null, completedAt: new Date() }
        : { status: "failed", error: result.error, completedAt: new Date() } });
      await deps.sync(child);
    }
    if (await deps.busy()) return;
    if (await prisma.generateJob.count({ where: { recipe: { in: [SPARK_VIDEO_RECIPE, ...LTX25_RECIPES] }, status: "running" } })) return;
    const next = await prisma.generateJob.findFirst({ where: { recipe: SPARK_VIDEO_RECIPE, status: "queued" }, orderBy: { createdAt: "asc" } });
    if (!next) return;
    const claim = await prisma.generateJob.updateMany({ where: { id: next.id, status: "queued" }, data: { status: "running", startedAt: new Date() } });
    if (!claim.count) return;
    try {
      const receipt = await deps.submit(next);
      await prisma.generateJob.update({ where: { id: next.id }, data: { modalCallId: receipt } });
    } catch (error) {
      const child = await prisma.generateJob.update({ where: { id: next.id }, data: { status: "failed", error: `Local submission stopped for review: ${error instanceof Error ? error.message : String(error)}`.slice(0, 1000), completedAt: new Date() } });
      await deps.sync(child);
    }
  });
}
