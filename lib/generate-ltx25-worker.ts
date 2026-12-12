import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { prisma } from "./prisma";
import { withLongformLock } from "./generate-longform-lock";
import { motionSourceBytes } from "./generate-modal-video";
import { persistJobMp4s } from "./generate-output-persist";
import { syncLongformFromChild } from "./generate-longform-advance";
import { LTX25_HEARTBEAT, LTX25_RECIPES, ltx25CardSchema } from "./generate-ltx25";
import { ltx25BigJob, ltxDurationAllowed } from "./generate-ltx25-presets";
import { SPARK_VIDEO_RECIPE } from "./generate-video-provider";

const exec = promisify(execFile);
const root = join(homedir(), "ltx25-jobs");
const holdPath = join(root, "big-hold.json");
const KIB = 1024 * 1024;
export const LTX25_SMALL_FREE_KIB = 24 * KIB;
export const LTX25_BIG_FREE_KIB = 80 * KIB;
export const LTX25_WATCHDOG_FREE_KIB = 10 * KIB;

export type LtxBigHold = { pausedTimer: boolean; stoppedQwen: boolean };

export async function beginLtxBigJob(deps: {
  anyUnitActive: () => Promise<boolean>;
  timerActive: () => Promise<boolean>;
  pauseTimer: () => Promise<void>;
  resumeTimer: () => Promise<void>;
  qwenRunning: () => Promise<boolean>;
  stopQwen: () => Promise<void>;
  startQwen: () => Promise<void>;
  memAvailableKib: () => Promise<number>;
}): Promise<{ ready: true; hold: LtxBigHold } | { ready: false; hold: LtxBigHold | null }> {
  if (await deps.anyUnitActive()) return { ready: false, hold: null };
  const pausedTimer = await deps.timerActive();
  if (pausedTimer) await deps.pauseTimer();
  const stoppedQwen = await deps.qwenRunning();
  if (stoppedQwen) await deps.stopQwen();
  const hold = { pausedTimer, stoppedQwen };
  if (await deps.memAvailableKib() < LTX25_BIG_FREE_KIB) return { ready: false, hold };
  return { ready: true, hold };
}

export async function releaseLtxBigJob(deps: {
  resumeTimer: () => Promise<void>;
  startQwen: () => Promise<void>;
}, hold: LtxBigHold) {
  if (hold.stoppedQwen) await deps.startQwen();
  if (hold.pausedTimer) await deps.resumeTimer();
}

export function ltx25SystemdArgs(id: string, python: string, script: string, folder: string, big: boolean) {
  const args = ["--user", "--collect", `--unit=ltx25-${id}`,
    "-p", `MemoryMax=${big ? "110G" : "20G"}`, "-p", "MemorySwapMax=0",
    "-p", `RuntimeMaxSec=${big ? "3600" : "1800"}`, "-p", "Nice=10", "-p", "UMask=0077"];
  if (big) args.push("-p", `Environment=LTX25_MEM_FLOOR_KIB=${LTX25_WATCHDOG_FREE_KIB}`);
  args.push(python, script, folder);
  return args;
}
const folderFor = (id: string) => {
  if (!/^[a-zA-Z0-9]+$/.test(id)) throw new Error("Invalid local job id");
  return join(root, id);
};
// Wan ComfyUI. Vater's retired ComfyUI on 8189 is not polled.
export const LTX_COMFY_PORTS = [8190];

const UNREACHABLE_COMFY = new Set(["ECONNREFUSED", "EHOSTUNREACH", "ENETUNREACH", "ENOTFOUND", "EAI_AGAIN", "ETIMEDOUT"]);

function comfyUnreachable(error: unknown): boolean {
  const seen = new Set<unknown>();
  const walk = (current: unknown): boolean => {
    if (!current || typeof current !== "object" || seen.has(current)) return false;
    seen.add(current);
    const err = current as { name?: string; code?: string; cause?: unknown; errors?: unknown };
    if (err.name === "TimeoutError" || err.name === "AbortError") return true;
    if (typeof err.code === "string" && UNREACHABLE_COMFY.has(err.code)) return true;
    if (Array.isArray(err.errors) && err.errors.some(walk)) return true;
    return walk(err.cause);
  };
  return walk(error);
}

export async function queueBusy(port: number, fetchImpl: typeof fetch = fetch) {
  let response: Response;
  try {
    response = await fetchImpl(`http://127.0.0.1:${port}/queue`, { signal: AbortSignal.timeout(3000) });
  } catch (error) {
    if (comfyUnreachable(error)) return false;
    throw error;
  }
  if (!response.ok) throw new Error("Local GPU queue unavailable");
  const q = await response.json() as { queue_running?: unknown[]; queue_pending?: unknown[] };
  return Boolean(q.queue_running?.length || q.queue_pending?.length);
}

export async function releaseIdleCache(fetchImpl: typeof fetch = fetch) {
  for (const port of LTX_COMFY_PORTS) {
    let response: Response;
    try {
      response = await fetchImpl(`http://127.0.0.1:${port}/free`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ unload_models: true, free_memory: true }), signal: AbortSignal.timeout(5000) });
    } catch (error) {
      if (comfyUnreachable(error)) continue;
      throw error;
    }
    if (!response.ok) throw new Error("Could not release idle ComfyUI model cache");
  }
}

const production = {
  async profiles() {
    try { const marker=JSON.parse(await readFile(join(homedir(), "ltx25-validation", "enabled.json"), "utf8"));
      return Array.isArray(marker.profiles) ? marker.profiles.filter((x:unknown):x is string=>typeof x === "string") : ["720p:5"];
    } catch { return ["720p:5"]; }
  },
  async ready() {
    try {
      const validation = JSON.parse(await readFile(join(homedir(), "ltx25-validation", "enabled.json"), "utf8"));
      if (!(validation.ready === true && validation.code_revision === "c3a7efb18256cba2d76cc32f5b47811d7c9ad642" && validation.model_revision === "69ecadd4932572caf956135d41cbcdbd697aa442")) return false;
      const { stdout } = await exec("python3", [join(process.cwd(), "ops/ltx25/runtime.py")]);
      return JSON.parse(stdout).ready_for_import_test === true;
    } catch { return false; }
  },
  queueBusy,
  releaseIdleCache,
  async capacity() {
    return await this.memAvailableKib() >= LTX25_SMALL_FREE_KIB;
  },
  async memAvailableKib() {
    const mem = await readFile("/proc/meminfo", "utf8");
    return Number(mem.match(/^MemAvailable:\s+(\d+)/m)?.[1] || 0);
  },
  async anyLtxUnit() {
    try {
      const { stdout } = await exec("systemctl", ["--user", "list-units", "ltx25-*.service", "--state=active", "--no-legend", "--plain"]);
      return stdout.trim().length > 0;
    } catch { return false; }
  },
  async timerActive() {
    try {
      const { stdout } = await exec("systemctl", ["--user", "is-active", "generate-longform.timer"]);
      return stdout.trim() === "active";
    } catch { return false; }
  },
  async pauseTimer() { await exec("systemctl", ["--user", "stop", "generate-longform.timer"]); },
  async resumeTimer() { await exec("systemctl", ["--user", "start", "generate-longform.timer"]); },
  async qwenRunning() {
    try {
      const { stdout } = await exec("docker", ["inspect", "-f", "{{.State.Running}}", "vllm_qwen38"]);
      return stdout.trim() === "true";
    } catch { return false; }
  },
  async stopQwen() { await exec("docker", ["stop", "vllm_qwen38"]); },
  async startQwen() { await exec("docker", ["start", "vllm_qwen38"]); },
  async readHold() {
    try { return JSON.parse(await readFile(holdPath, "utf8")) as { id: string } & LtxBigHold; }
    catch { return null; }
  },
  async beginBigJob(id: string) {
    const existing = await this.readHold();
    if (existing && existing.id !== id) return "wait" as const;
    if (existing) {
      if (await this.memAvailableKib() < LTX25_BIG_FREE_KIB) {
        await releaseLtxBigJob(this, existing);
        await this.clearHold();
        return "wait" as const;
      }
      return "ready" as const;
    }
    const outcome = await beginLtxBigJob({
      anyUnitActive: () => this.anyLtxUnit(),
      timerActive: () => this.timerActive(),
      pauseTimer: () => this.pauseTimer(),
      resumeTimer: () => this.resumeTimer(),
      qwenRunning: () => this.qwenRunning(),
      stopQwen: () => this.stopQwen(),
      startQwen: () => this.startQwen(),
      memAvailableKib: () => this.memAvailableKib(),
    });
    if (!outcome.ready) {
      if (outcome.hold) await releaseLtxBigJob(this, outcome.hold);
      return "wait" as const;
    }
    await mkdir(root, { recursive: true, mode: 0o700 });
    await writeFile(holdPath, JSON.stringify({ id, ...outcome.hold }), { mode: 0o600 });
    return "ready" as const;
  },
  async clearHold() {
    try { await unlink(holdPath); } catch { /* already gone */ }
  },
  async releaseBigJob(id: string) {
    const hold = await this.readHold();
    if (!hold || hold.id !== id) return;
    await releaseLtxBigJob(this, hold);
    await this.clearHold();
  },
  async readResult(folder: string) { return JSON.parse(await readFile(join(folder, "result.json"), "utf8")) as { done?: boolean; failed?: boolean; error?: string }; },
  async active(id: string) { const { stdout } = await exec("systemctl", ["--user", "show", `ltx25-${id}.service`, "-p", "ActiveState", "--value"]); return ["active", "activating", "deactivating"].includes(stdout.trim()); },
  async store(id: string, folder: string) { const [stored] = await persistJobMp4s(id, [await readFile(join(folder, "output.mp4"))]); return stored; },
  sync: syncLongformFromChild,
  async prepare(id: string, raw: unknown) {
    const card = ltx25CardSchema.parse(raw);
    const folder = folderFor(id);
    await mkdir(folder, { recursive: true, mode: 0o700 });
    if (card.source_image_url) {
      const bytes = await motionSourceBytes(card.source_image_url);
      if (!bytes.length || bytes.length > 20 * 1024 * 1024) throw new Error("Starting image must be under 20 MB");
      await writeFile(join(folder, "source.png"), bytes, { mode: 0o600 });
    }
    await writeFile(join(folder, "input.json"), JSON.stringify(card), { mode: 0o600 });
  },
  async submit(id: string, raw?: unknown) {
    const card = raw && typeof raw === "object" ? raw as { resolution?: string; seconds?: number } : {};
    const big = ltx25BigJob(String(card.resolution || "720p"), Number(card.seconds || 5));
    await exec("systemd-run", ltx25SystemdArgs(id,
      join(homedir(), "ltx25-runtime/.venv/bin/python"),
      join(process.cwd(), "ops/ltx25/render_job.py"),
      folderFor(id), big));
  },
};

export async function tickLtx25Jobs(overrides: Partial<typeof production> = {}) {
  if (process.env.GENERATE_LTX25_ENABLED !== "1") return;
  const deps = { ...production, ...overrides };
  const healthy = await deps.ready();
  const profiles = await deps.profiles();
  await prisma.generateJob.upsert({ where: { id: LTX25_HEARTBEAT },
    create: { id: LTX25_HEARTBEAT, recipe: LTX25_HEARTBEAT, backend: "spark", createdBy: "system", status: healthy ? "done" : "failed", cardJson: { profiles, addons: true } },
    update: { status: healthy ? "done" : "failed", cardJson: { checkedAt: new Date().toISOString(), profiles, addons: true } } });
  await withLongformLock("spark-video-gpu", async () => {
    const running = await prisma.generateJob.findMany({ where: { recipe: { in: LTX25_RECIPES }, status: "running" } });
    for (const row of running) {
      const folder = folderFor(row.id);
      let result: { done?: boolean; failed?: boolean; error?: string };
      try { result = await deps.readResult(folder); }
      catch {
        if (await deps.active(row.id)) continue;
        result = { failed: true, error: "Local render stopped without a result. Review the retained local receipt before retrying." };
      }
      const finished = ltx25BigJob(String((row.cardJson as { resolution?: string })?.resolution || "720p"), Number((row.cardJson as { seconds?: number })?.seconds || 5));
      if (result.done) {
        // Storage errors leave the original receipt running; never regenerate.
        const stored = await deps.store(row.id, folder);
        if (!stored) throw new Error("LTX clip finished but private storage is unavailable");
        const saved = await prisma.generateJob.update({ where: { id: row.id }, data: { status: "done", outputUrls: [stored], error: null, completedAt: new Date() } });
        await deps.sync(saved);
        if (finished) await deps.releaseBigJob(row.id);
      } else {
        const saved = await prisma.generateJob.update({ where: { id: row.id }, data: { status: "failed", error: result.error || "Local render failed", completedAt: new Date() } });
        await deps.sync(saved);
        if (finished) await deps.releaseBigJob(row.id);
      }
    }
    if (!healthy || await prisma.generateJob.count({ where: { recipe: { in: [...LTX25_RECIPES, SPARK_VIDEO_RECIPE] }, status: "running" } })) return;
    const next = await prisma.generateJob.findFirst({ where: { recipe: { in: LTX25_RECIPES }, status: "queued" }, orderBy: { createdAt: "asc" } });
    if (!next) return;
    for (const port of LTX_COMFY_PORTS) if (await deps.queueBusy(port)) return;
    await deps.releaseIdleCache();
    let card;
    try { card = ltx25CardSchema.parse(next.cardJson); }
    catch (error) {
      const saved = await prisma.generateJob.update({ where: { id: next.id }, data: { status: "failed", error: String(error).slice(0, 1000), completedAt: new Date() } });
      await deps.sync(saved); return;
    }
    if (!ltxDurationAllowed(card.resolution, card.seconds)) {
      const saved = await prisma.generateJob.update({ where: { id: next.id }, data: { status: "failed", error: "That LTX size and length is not offered.", completedAt: new Date() } });
      await deps.sync(saved); return;
    }
    const big = ltx25BigJob(card.resolution, card.seconds);
    if (big) {
      if (await deps.beginBigJob(next.id) === "wait") return;
    } else if (!await deps.capacity()) return;
    try {
      if (!profiles.includes(`${card.resolution}:${card.seconds}`)) throw new Error("This LTX resolution/duration is not validated on Spark.");
      await deps.prepare(next.id, next.cardJson);
    }
    catch (error) {
      if (big) await deps.releaseBigJob(next.id);
      const saved = await prisma.generateJob.update({ where: { id: next.id }, data: { status: "failed", error: String(error).slice(0, 1000), completedAt: new Date() } });
      await deps.sync(saved); return;
    }
    const claim = await prisma.generateJob.updateMany({ where: { id: next.id, status: "queued" }, data: { status: "running", modalCallId: `ltx25-${next.id}`, startedAt: new Date() } });
    if (!claim.count) return;
    // Receipt is committed before launch. An uncertain launch is collected or
    // stopped for review on the next tick, never submitted a second time.
    await deps.submit(next.id, card);
  });
}
