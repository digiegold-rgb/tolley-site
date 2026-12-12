/**
 * Vercel-side ffmpeg for /generate Motion: 0.5× remux, concat stitch, and
 * last-frame extract (Motion 1, Motion 2, and Cinema).
 *
 * Vercel Node has no system ffmpeg. Remux, stitch, and extract share one
 * resolver — do not spawn a bare `ffmpeg` first:
 *   FFMPEG_PATH → FFMPEG → require("ffmpeg-static") → PATH `ffmpeg`
 *
 * A missing env path is skipped. Do not rely on a Vercel env pointing at a
 * nonexistent binary. ffmpeg-static is a dependency and is file-traced into
 * the generate serverless functions.
 *
 * If the binary is still missing after that, remux callers may fall back
 * (playbackRate for slow-mo); stitch and last-frame extract error clearly.
 */

import { spawn } from "node:child_process";
import { chmodSync, existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ffmpegStatic from "ffmpeg-static";

export const SLOW_MO_RATE = 0.5;
export const SLOW_MO_SETPTS = 2; // 1 / 0.5

const PATH_FALLBACK = "ffmpeg";

function skipFallbacks(env: NodeJS.ProcessEnv): boolean {
  const v = (env.FFMPEG_SKIP_FALLBACKS || "").trim().toLowerCase();
  return v === "1" || v === "true";
}

function ensureExecutable(bin: string): void {
  if (bin === PATH_FALLBACK || bin === "ffmpeg.exe") return;
  try {
    chmodSync(bin, 0o755);
  } catch {
    /* spawn reports the real error */
  }
}

function usableFile(bin: string | undefined | null): string | undefined {
  const p = (bin || "").trim();
  if (!p || p === PATH_FALLBACK || p === "ffmpeg.exe") return undefined;
  if (!existsSync(p)) return undefined;
  ensureExecutable(p);
  return p;
}

/** require("ffmpeg-static") — import keeps Next from stripping the package. */
function ffmpegStaticBin(): string | undefined {
  const fromImport = usableFile(typeof ffmpegStatic === "string" ? ffmpegStatic : null);
  if (fromImport) return fromImport;
  try {
    const req = createRequire(import.meta.url);
    const loaded = req("ffmpeg-static") as unknown;
    const fromRequire = usableFile(typeof loaded === "string" ? loaded : null);
    if (fromRequire) return fromRequire;
  } catch {
    /* webpack chunk path — fall through to traced cwd copy */
  }
  try {
    const req = createRequire(join(process.cwd(), "package.json"));
    const loaded = req("ffmpeg-static") as unknown;
    const fromCwd = usableFile(typeof loaded === "string" ? loaded : null);
    if (fromCwd) return fromCwd;
  } catch {
    /* not in this bundle */
  }
  return usableFile(join(process.cwd(), "node_modules", "ffmpeg-static", "ffmpeg"));
}

/**
 * Shared by remux, stitch, and last-frame extract.
 * FFMPEG_PATH → FFMPEG → require("ffmpeg-static") → `ffmpeg`.
 * Nonexistent env paths are skipped so a stale Vercel env cannot cause ENOENT.
 */
export function ffmpegBin(env: NodeJS.ProcessEnv = process.env): string {
  if (skipFallbacks(env)) {
    return (env.FFMPEG_PATH || env.FFMPEG || PATH_FALLBACK).trim() || PATH_FALLBACK;
  }
  const fromPath = usableFile(env.FFMPEG_PATH);
  if (fromPath) return fromPath;
  const fromFfmpeg = usableFile(env.FFMPEG);
  if (fromFfmpeg) return fromFfmpeg;
  const fromStatic = ffmpegStaticBin();
  if (fromStatic) return fromStatic;
  return PATH_FALLBACK;
}

/** Same resolver as ffmpegBin — remux / stitch / extract all go through here. */
export function resolveFfmpegPath(env: NodeJS.ProcessEnv = process.env): string {
  return ffmpegBin(env);
}

export async function isFfmpegAvailable(
  env: NodeJS.ProcessEnv = process.env,
): Promise<{ ok: boolean; bin: string; error?: string }> {
  const bin = ffmpegBin(env);
  try {
    const { code, stderr } = await run(bin, ["-version"], { timeoutMs: 8_000 });
    if (code === 0) return { ok: true, bin };
    return { ok: false, bin, error: stderr.slice(0, 240) || `ffmpeg exited ${code}` };
  } catch (err) {
    return {
      ok: false,
      bin,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export function slowMoLabel(slowMo: boolean): string {
  return slowMo ? "0.5× slow-mo" : "1×";
}

/** Playback rate for the in-page player when the file was not remuxed. */
export function playbackRateForSlowMo(slowMo: boolean, remuxed: boolean): number {
  if (slowMo && !remuxed) return SLOW_MO_RATE;
  return 1;
}

async function run(
  bin: string,
  args: string[],
  opts?: { timeoutMs?: number; onStdout?: (chunk: string) => void },
): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`ffmpeg timed out after ${opts?.timeoutMs || 60_000}ms`));
    }, opts?.timeoutMs || 60_000);
    child.stdout.on("data", (d: Buffer) => {
      const text = d.toString("utf8");
      stdout += text;
      opts?.onStdout?.(text);
    });
    child.stderr.on("data", (d: Buffer) => {
      stderr += d.toString("utf8");
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? 1, stdout, stderr });
    });
  });
}

async function withTempDir<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), "gen-ff-"));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/**
 * Remux / re-encode so wall-clock duration is 2× (0.5× play).
 * Video-only (Wan clips have no speech we need). Falls back to throw.
 */
export async function remuxSlowMo(
  input: Buffer,
  env: NodeJS.ProcessEnv = process.env,
): Promise<Buffer> {
  const avail = await isFfmpegAvailable(env);
  if (!avail.ok) {
    throw new Error(`ffmpeg not available for 0.5× remux (${avail.error || "not on PATH"})`);
  }
  return withTempDir(async (dir) => {
    const src = join(dir, "in.mp4");
    const dest = join(dir, "out.mp4");
    await writeFile(src, input);
    const { code, stderr } = await run(
      avail.bin,
      [
        "-y",
        "-i",
        src,
        "-filter:v",
        `setpts=${SLOW_MO_SETPTS}*PTS`,
        "-an",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "20",
        "-movflags",
        "+faststart",
        dest,
      ],
      { timeoutMs: 90_000 },
    );
    if (code !== 0) {
      throw new Error(`ffmpeg slow-mo remux failed: ${stderr.slice(-400)}`);
    }
    const out = await readFile(dest);
    if (!out.length) throw new Error("ffmpeg slow-mo produced an empty file");
    return out;
  });
}

/**
 * Last video frame of an MP4 as a PNG.
 * Motion 2, Cinema (Kling and Seedance), and Motion 1’s “previous clip’s last
 * frame” option all call this — do not add a second extractor.
 */
export async function extractLastFrame(
  input: Buffer,
  env: NodeJS.ProcessEnv = process.env,
): Promise<Buffer> {
  if (!input.length) throw new Error("Need an MP4 to extract the last frame");
  const avail = await isFfmpegAvailable(env);
  if (!avail.ok) {
    throw new Error(
      `ffmpeg not available for last-frame extract (${avail.error || "not on PATH"}). Motion 2 continuity needs ffmpeg on this runtime.`,
    );
  }
  return withTempDir(async (dir) => {
    const src = join(dir, "in.mp4");
    const dest = join(dir, "last.png");
    await writeFile(src, input);
    const attempts: string[][] = [
      ["-y", "-sseof", "-0.05", "-i", src, "-frames:v", "1", "-update", "1", dest],
      ["-y", "-sseof", "-0.2", "-i", src, "-frames:v", "1", "-update", "1", dest],
      ["-y", "-i", src, "-vf", "select='eq(n\\,N-1)'", "-vsync", "vfr", "-frames:v", "1", dest],
    ];
    let lastErr = "";
    for (let i = 0; i < attempts.length; i++) {
      const { code, stderr } = await run(avail.bin, attempts[i], { timeoutMs: 30_000 });
      if (code === 0) {
        try {
          const out = await readFile(dest);
          if (out.length >= 8 && out[0] === 0x89 && out[1] === 0x50) return out;
        } catch {
          /* try next */
        }
      }
      lastErr = stderr.slice(-400);
      if (i === attempts.length - 1) {
        throw new Error(`ffmpeg last-frame extract failed: ${lastErr || `exited ${code}`}`);
      }
    }
    throw new Error(`ffmpeg last-frame extract failed: ${lastErr}`);
  });
}

export type ClipAudioProbe = {
  durationSec: number;
  hasAudio: boolean;
  sampleRate: number;
  channels: number;
  /** Display size from `ffmpeg -i`, when the banner includes a video stream. */
  width?: number;
  height?: number;
};

function pictureSize(stderr: string): { width?: number; height?: number } {
  const video = /Video:[^\n]*?(\d{2,5})x(\d{2,5})/.exec(stderr);
  if (!video) return {};
  const width = Number(video[1]);
  const height = Number(video[2]);
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 2 || height < 2) return {};
  return { width, height };
}

/** Even H.264 frame size. Odd inputs round down, never below 2. */
export function evenFrameSize(width: number, height: number): { width: number; height: number } {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 2 || height < 2) {
    throw new Error("Need a clip size of at least 2×2 to stitch");
  }
  return {
    width: Math.max(2, Math.floor(width / 2) * 2),
    height: Math.max(2, Math.floor(height / 2) * 2),
  };
}

/**
 * Latest ffmpeg `-progress pipe:1` ratio, 0–1.
 * `out_time_ms` is microseconds (ffmpeg's historical name).
 */
export function ffmpegProgressRatio(text: string, totalSec: number): number | null {
  if (!(totalSec > 0)) return null;
  const marks = [...text.matchAll(/out_time_ms=(\d+)/g)];
  if (marks.length) {
    const us = Number(marks[marks.length - 1][1]);
    if (Number.isFinite(us)) return Math.max(0, Math.min(1, us / 1_000_000 / totalSec));
  }
  const clocks = [...text.matchAll(/out_time=(\d+):(\d+):(\d+(?:\.\d+)?)/g)];
  if (!clocks.length) return null;
  const last = clocks[clocks.length - 1];
  const sec = Number(last[1]) * 3600 + Number(last[2]) * 60 + Number(last[3]);
  if (!Number.isFinite(sec)) return null;
  return Math.max(0, Math.min(1, sec / totalSec));
}

export const STITCH_AUDIO_FALLBACK = { sampleRate: 48000, channels: 2 } as const;

/** Parse `ffmpeg -i` stderr. Returns null when duration is missing. */
export function parseFfmpegProbe(stderr: string): ClipAudioProbe | null {
  const dur = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(stderr);
  if (!dur) return null;
  const durationSec = Number(dur[1]) * 3600 + Number(dur[2]) * 60 + Number(dur[3]);
  if (!Number.isFinite(durationSec) || durationSec <= 0) return null;
  const audio =
    /Stream\s+#\d+:\d+(?:\[[^\]]+\])?(?:\([^)]+\))?:\s*Audio:\s*[^,\n]+,\s*(\d+)\s*Hz,\s*([^,\n]+)/.exec(
      stderr,
    );
  if (!audio) return { durationSec, hasAudio: false, sampleRate: 0, channels: 0, ...pictureSize(stderr) };
  const sampleRate = Number(audio[1]);
  const layout = audio[2].trim().toLowerCase();
  let channels = 2;
  if (layout.startsWith("mono")) channels = 1;
  else if (layout.startsWith("stereo")) channels = 2;
  else if (layout.includes("5.1")) channels = 6;
  else {
    const n = /(\d+)\s+channels?/.exec(layout);
    if (n) channels = Number(n[1]);
  }
  return {
    durationSec,
    hasAudio: true,
    sampleRate: Number.isFinite(sampleRate) && sampleRate > 0 ? sampleRate : 0,
    channels: Number.isFinite(channels) && channels > 0 ? channels : 2,
    ...pictureSize(stderr),
  };
}

export function stitchAudioTarget(clips: ClipAudioProbe[]): { sampleRate: number; channels: number } {
  const hit = clips.find((c) => c.hasAudio && c.sampleRate > 0 && c.channels > 0);
  return {
    sampleRate: hit?.sampleRate || STITCH_AUDIO_FALLBACK.sampleRate,
    channels: hit?.channels || STITCH_AUDIO_FALLBACK.channels,
  };
}

/** True when concat-demuxer stream copy would drop or mismatch audio. */
export function clipsNeedAudioNormalize(clips: ClipAudioProbe[]): boolean {
  if (clips.length < 2) return false;
  const target = stitchAudioTarget(clips);
  return clips.some(
    (c) => !c.hasAudio || c.sampleRate !== target.sampleRate || c.channels !== target.channels,
  );
}

export function channelLayoutName(channels: number): string {
  if (channels <= 1) return "mono";
  if (channels === 6) return "5.1";
  return "stereo";
}

/**
 * Fade that fits every clip. A requested fade longer than the shortest clip
 * (minus a small tail) cannot produce a positive xfade offset, so callers
 * concat instead of emitting a broken graph.
 */
export function effectiveCrossfadeSec(durationsSec: number[], requested: number): number {
  if (!(requested > 0) || durationsSec.length < 2) return 0;
  const shortest = Math.min(...durationsSec);
  if (!Number.isFinite(shortest) || shortest <= 0) return 0;
  const max = shortest - 0.04;
  if (requested > max) return 0;
  return requested;
}

/**
 * xfade offset for each join, from real durations.
 * offset_k = sum(d[0..k]) − (k+1)×fade.
 */
export function xfadeOffsets(durationsSec: number[], fadeSec: number): number[] {
  const offsets: number[] = [];
  let sum = 0;
  for (let k = 0; k < durationsSec.length - 1; k++) {
    sum += durationsSec[k];
    offsets.push(sum - (k + 1) * fadeSec);
  }
  return offsets;
}

function secLabel(n: number): string {
  const s = n.toFixed(3).replace(/0+$/, "").replace(/\.$/, "");
  return s || "0";
}

export type StitchFilterGraph = {
  filter: string;
  fadeSec: number;
  videoLabel: "[v]";
  audioLabel: "[a]";
};

/**
 * Re-encode stitch graph with one video and one audio output.
 * A clip with no audio stream gets anullsrc at the shared rate and layout
 * before concat or acrossfade. N clips chain xfade/acrossfade; N=1 is null
 * (the caller returns the single buffer).
 */
function fittedVideo(index: number, fit?: { width: number; height: number }): string {
  if (!fit) return `[${index}:v:0]format=yuv420p,setsar=1[v${index}]`;
  const { width, height } = fit;
  return `[${index}:v:0]scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1,format=yuv420p[v${index}]`;
}

export function buildStitchFilterGraph(
  clips: ClipAudioProbe[],
  requestedFadeSec = 0,
  fit?: { width: number; height: number },
): StitchFilterGraph | null {
  if (clips.length < 2) return null;
  const target = stitchAudioTarget(clips);
  const layout = channelLayoutName(target.channels);
  // A fitted stitch is hard cuts. Crossfade would fight the shared frame size.
  const fade = fit
    ? 0
    : effectiveCrossfadeSec(
        clips.map((c) => c.durationSec),
        requestedFadeSec,
      );
  const parts: string[] = [];
  for (let i = 0; i < clips.length; i++) {
    parts.push(fittedVideo(i, fit));
    if (clips[i].hasAudio) {
      parts.push(
        `[${i}:a:0]aformat=sample_rates=${target.sampleRate}:channel_layouts=${layout},asetpts=PTS-STARTPTS[a${i}]`,
      );
    } else {
      parts.push(
        `anullsrc=channel_layout=${layout}:sample_rate=${target.sampleRate},atrim=duration=${secLabel(clips[i].durationSec)},asetpts=PTS-STARTPTS[a${i}]`,
      );
    }
  }
  if (fade > 0) {
    const offsets = xfadeOffsets(
      clips.map((c) => c.durationSec),
      fade,
    );
    let vPrev = "v0";
    let aPrev = "a0";
    for (let k = 0; k < clips.length - 1; k++) {
      const vOut = k === clips.length - 2 ? "v" : `vx${k + 1}`;
      const aOut = k === clips.length - 2 ? "a" : `ax${k + 1}`;
      parts.push(
        `[${vPrev}][v${k + 1}]xfade=transition=fade:duration=${secLabel(fade)}:offset=${secLabel(offsets[k])}[${vOut}]`,
      );
      parts.push(`[${aPrev}][a${k + 1}]acrossfade=d=${secLabel(fade)}:c1=tri:c2=tri[${aOut}]`);
      vPrev = vOut;
      aPrev = aOut;
    }
  } else {
    parts.push(
      clips.map((_, i) => `[v${i}][a${i}]`).join("") + `concat=n=${clips.length}:v=1:a=1[v][a]`,
    );
  }
  return { filter: parts.join(";"), fadeSec: fade, videoLabel: "[v]", audioLabel: "[a]" };
}

async function probeClipFile(bin: string, file: string): Promise<ClipAudioProbe> {
  const { stdout, stderr } = await run(bin, ["-hide_banner", "-i", file], { timeoutMs: 20_000 });
  const parsed = parseFfmpegProbe(`${stdout}\n${stderr}`);
  if (!parsed) {
    throw new Error(`ffmpeg could not read clip duration (${stderr.slice(-300) || "no duration"})`);
  }
  return parsed;
}

async function remuxNormalizedAudio(
  bin: string,
  src: string,
  probe: ClipAudioProbe,
  target: { sampleRate: number; channels: number },
  dest: string,
): Promise<void> {
  const layout = channelLayoutName(target.channels);
  const args = probe.hasAudio
    ? [
        "-y",
        "-i",
        src,
        "-map",
        "0:v:0",
        "-map",
        "0:a:0",
        "-c:v",
        "copy",
        "-c:a",
        "aac",
        "-ar",
        String(target.sampleRate),
        "-ac",
        String(target.channels),
        dest,
      ]
    : [
        "-y",
        "-i",
        src,
        "-f",
        "lavfi",
        "-t",
        secLabel(probe.durationSec),
        "-i",
        `anullsrc=channel_layout=${layout}:sample_rate=${target.sampleRate}`,
        "-map",
        "0:v:0",
        "-map",
        "1:a:0",
        "-c:v",
        "copy",
        "-c:a",
        "aac",
        "-shortest",
        dest,
      ];
  const { code, stderr } = await run(bin, args, { timeoutMs: 60_000 });
  if (code !== 0) {
    throw new Error(`ffmpeg silent-audio remux failed: ${stderr.slice(-400)}`);
  }
}

/**
 * Concat many already-encoded H.264 clips via the concat demuxer (stream copy).
 * This is the Motion 2 / Cinema stitch path — 36×5s clips would blow Vercel
 * 120s if we re-encoded video. Clips missing audio (or with a mismatched
 * rate/layout) get a silent or normalized AAC track first so the demuxer
 * keeps one audio stream. Motion 1 uses concatMp4s (re-encode) for mixed slow-mo.
 */
export async function concatMp4sCopy(
  clips: Buffer[],
  env: NodeJS.ProcessEnv = process.env,
  opts?: { normalizeVideoTimebase?: boolean },
): Promise<Buffer> {
  if (clips.length < 1) throw new Error("Need at least one clip to stitch");
  if (clips.length === 1) return clips[0];
  const avail = await isFfmpegAvailable(env);
  if (!avail.ok) {
    throw new Error(
      `ffmpeg not available for longform stitch on this runtime (${avail.error || "not on PATH"}). Motion 2 stitch is Vercel Node concat-demuxer (stream copy), not Spark.`,
    );
  }
  return withTempDir(async (dir) => {
    const listPath = join(dir, "list.txt");
    const dest = join(dir, "out.mp4");
    const paths: string[] = [];
    for (let i = 0; i < clips.length; i++) {
      const p = join(dir, `c${i}.mp4`);
      await writeFile(p, clips[i]);
      paths.push(p);
    }
    const probes: ClipAudioProbe[] = [];
    for (const p of paths) probes.push(await probeClipFile(avail.bin, p));
    let listPaths = paths;
    if (clipsNeedAudioNormalize(probes)) {
      const target = stitchAudioTarget(probes);
      listPaths = [];
      for (let i = 0; i < paths.length; i++) {
        const normalized = join(dir, `n${i}.mp4`);
        await remuxNormalizedAudio(avail.bin, paths[i], probes[i], target, normalized);
        listPaths.push(normalized);
      }
    }
    if (opts?.normalizeVideoTimebase) {
      const normalizedPaths: string[] = [];
      for (let i = 0; i < listPaths.length; i++) {
        const normalized = join(dir, `timebase-${i}.mp4`);
        const { code, stderr } = await run(avail.bin,
          ["-y", "-i", listPaths[i], "-map", "0:v:0", "-map", "0:a?", "-c", "copy", "-video_track_timescale", "90000", "-movflags", "+faststart", normalized],
          { timeoutMs: 30000 });
        if (code !== 0) throw new Error(`Video timestamp normalization failed: ${stderr.slice(-400)}`);
        normalizedPaths.push(normalized);
      }
      listPaths = normalizedPaths;
    }
    const lines = listPaths.map((p) => `file '${p.replace(/'/g, "'\\''")}'`);
    await writeFile(listPath, lines.join("\n") + "\n");
    const { code, stderr } = await run(
      avail.bin,
      ["-y", "-f", "concat", "-safe", "0", "-i", listPath, "-c", "copy", "-movflags", "+faststart", dest],
      { timeoutMs: 110_000 },
    );
    if (code !== 0) {
      throw new Error(
        `ffmpeg concat-demuxer (stream copy) failed: ${stderr.slice(-400)}. Re-encode concat is Motion 1 only — 36 clips would exceed Vercel 120s.`,
      );
    }
    const out = await readFile(dest);
    if (!out.length) throw new Error("ffmpeg longform stitch produced an empty file");
    return out;
  });
}

/**
 * Re-encode concat, with optional chained crossfade. Mixed Wan I2V / remuxed
 * slow-mo files become one H.264 + AAC stream. Audio is always mapped.
 * A clip with no audio gets anullsrc before concat or acrossfade.
 * Crossfade offsets come from ffprobe-equivalent durations (`ffmpeg -i`) and
 * chain for N clips. A fade that does not fit the shortest clip falls back
 * to concat so the offset cannot be the old hardcoded 4s.
 */
export async function concatMp4s(
  clips: Buffer[],
  opts?: {
    crossfadeSec?: number;
    /** Scale and pad every clip to the first clip's even frame size. Hard cuts. */
    fitToFirst?: boolean;
    timeoutMs?: number;
    onProgress?: (ratio: number) => void;
  },
  env: NodeJS.ProcessEnv = process.env,
): Promise<Buffer> {
  if (clips.length < 1) throw new Error("Need at least one clip to stitch");
  if (clips.length === 1) return clips[0];
  const avail = await isFfmpegAvailable(env);
  if (!avail.ok) {
    throw new Error(
      `ffmpeg not available for stitch on this runtime (${avail.error || "not on PATH"}). Stitch runs on Vercel Node, not Spark.`,
    );
  }
  const requested = opts?.crossfadeSec && opts.crossfadeSec > 0 ? opts.crossfadeSec : 0;
  return withTempDir(async (dir) => {
    const paths: string[] = [];
    for (let i = 0; i < clips.length; i++) {
      const p = join(dir, `c${i}.mp4`);
      await writeFile(p, clips[i]);
      paths.push(p);
    }
    const probes: ClipAudioProbe[] = [];
    for (const p of paths) probes.push(await probeClipFile(avail.bin, p));
    let fit: { width: number; height: number } | undefined;
    if (opts?.fitToFirst) {
      const width = probes[0]?.width;
      const height = probes[0]?.height;
      if (!width || !height) throw new Error("ffmpeg could not read the first clip's picture size");
      fit = evenFrameSize(width, height);
    }
    const graph = buildStitchFilterGraph(probes, fit ? 0 : requested, fit);
    if (!graph) throw new Error("Need at least two clips to stitch");
    const dest = join(dir, "out.mp4");
    const inputs = paths.flatMap((p) => ["-i", p]);
    const totalSec = probes.reduce((sum, probe) => sum + probe.durationSec, 0);
    let progressBuf = "";
    const { code, stderr } = await run(
      avail.bin,
      [
        "-y",
        ...inputs,
        "-filter_complex",
        graph.filter,
        "-map",
        graph.videoLabel,
        "-map",
        graph.audioLabel,
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "20",
        "-c:a",
        "aac",
        "-b:a",
        "128k",
        "-movflags",
        "+faststart",
        ...(opts?.onProgress ? ["-progress", "pipe:1", "-nostats"] : []),
        dest,
      ],
      {
        timeoutMs: opts?.timeoutMs ?? 120_000,
        onStdout: opts?.onProgress
          ? (chunk) => {
              progressBuf = (progressBuf + chunk).slice(-6000);
              const ratio = ffmpegProgressRatio(progressBuf, totalSec);
              if (ratio != null) opts.onProgress!(ratio);
            }
          : undefined,
      },
    );
    if (code !== 0) {
      throw new Error(`ffmpeg stitch failed: ${stderr.slice(-400)}`);
    }
    const out = await readFile(dest);
    if (!out.length) throw new Error("ffmpeg stitch produced an empty file");
    return out;
  });
}
