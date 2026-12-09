import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { concatMp4sCopy } from "../lib/generate-ffmpeg";

async function main() {
const dir = await mkdtemp(join(tmpdir(), "ltx-export-"));
try {
  const clips: Buffer[] = [];
  for (const [i, fps] of ["81/5", "24"].entries()) {
    const path = join(dir, `${i}.mp4`);
    execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", `color=c=blue:s=64x64:r=${fps}:d=5`,
      ...(i === 0 ? ["-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000:duration=5"] : []),
      "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", path]);
    clips.push(await readFile(path));
  }
  const output = join(dir, "mixed.mp4");
  await writeFile(output, await concatMp4sCopy(clips, process.env, { normalizeVideoTimebase: true }));
  const probe = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration:stream=codec_type", "-of", "json", output], { encoding: "utf8" }));
  assert.ok(Math.abs(Number(probe.format.duration) - 10) < 0.15, `Unexpected duration ${probe.format.duration}`);
  assert.ok(probe.streams.some((s: {codec_type:string}) => s.codec_type === "audio"));
  const packets = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-select_streams", "v", "-show_entries", "packet=dts", "-of", "json", output], { encoding: "utf8" })).packets;
  for (let i = 1; i < packets.length; i++) assert.ok(packets[i].dts > packets[i - 1].dts, "Video timestamps must increase");
  execFileSync("ffmpeg", ["-v", "error", "-xerror", "-i", output, "-enc_time_base", "1:90000", "-fps_mode", "passthrough", "-f", "null", "-"]);
  console.log("PASS: mixed Wan/LTX frame rates, audio padding, timestamps, duration and full decode");
} finally {
  await rm(dir, {recursive:true, force:true});
}
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
