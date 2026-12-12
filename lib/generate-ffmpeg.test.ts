import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildStitchFilterGraph,
  clipsNeedAudioNormalize,
  concatMp4s,
  concatMp4sCopy,
  effectiveCrossfadeSec,
  evenFrameSize,
  extractLastFrame,
  ffmpegBin,
  ffmpegProgressRatio,
  isFfmpegAvailable,
  parseFfmpegProbe,
  playbackRateForSlowMo,
  remuxSlowMo,
  resolveFfmpegPath,
  slowMoLabel,
  xfadeOffsets,
  type ClipAudioProbe,
} from "./generate-ffmpeg.ts";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

function run(bin: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { stdio: "ignore" });
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`exit ${code}`))));
  });
}

describe("ffmpegBin", () => {
  it("prefers an existing FFMPEG_PATH over ffmpeg-static / PATH", () => {
    const bin = ffmpegBin({ FFMPEG_PATH: process.execPath });
    assert.equal(bin, process.execPath);
    assert.equal(resolveFfmpegPath({ FFMPEG_PATH: process.execPath }), bin);
  });

  it("skips a nonexistent FFMPEG_PATH and uses ffmpeg-static", async (t) => {
    const avail = await isFfmpegAvailable({ FFMPEG_PATH: "/no/such/ffmpeg-bin" });
    if (!avail.ok || !avail.bin || avail.bin === "ffmpeg" || !existsSync(avail.bin)) {
      t.skip("ffmpeg binary is not installed in this environment");
      return;
    }
    assert.notEqual(avail.bin, "/no/such/ffmpeg-bin");
    assert.equal(ffmpegBin({ FFMPEG_PATH: "/no/such/ffmpeg-bin" }), avail.bin);
  });

  it("resolves require('ffmpeg-static') instead of a bare PATH spawn", (t) => {
    const bin = ffmpegBin({});
    if (bin === "ffmpeg" || !existsSync(bin)) {
      t.skip("ffmpeg binary is not installed in this environment");
      return;
    }
    assert.match(bin, /ffmpeg-static|ffmpeg/);
  });
});

describe("last-frame extract errors", () => {
  it("fails clearly when every ffmpeg candidate is missing", async () => {
    await assert.rejects(
      () =>
        extractLastFrame(Buffer.from("not-an-mp4"), {
          FFMPEG_PATH: "/no/such/ffmpeg-bin",
          FFMPEG_SKIP_FALLBACKS: "1",
        }),
      /ffmpeg not available for last-frame extract/,
    );
  });
});

describe("stitch filter graph", () => {
  const clip = (partial: Partial<ClipAudioProbe> & Pick<ClipAudioProbe, "durationSec">): ClipAudioProbe => ({
    hasAudio: true,
    sampleRate: 48000,
    channels: 2,
    ...partial,
  });

  it("builds nothing for a single clip", () => {
    assert.equal(buildStitchFilterGraph([clip({ durationSec: 5 })], 0.25), null);
    assert.deepEqual(xfadeOffsets([5], 0.25), []);
  });

  it("concats two clips and keeps audio, including a silent pad", () => {
    const graph = buildStitchFilterGraph(
      [clip({ durationSec: 5 }), clip({ durationSec: 4.5, hasAudio: false, sampleRate: 0, channels: 0 })],
      0,
    );
    assert.ok(graph);
    assert.equal(graph.fadeSec, 0);
    assert.match(graph.filter, /concat=n=2:v=1:a=1\[v\]\[a\]/);
    assert.match(graph.filter, /anullsrc=channel_layout=stereo:sample_rate=48000/);
    assert.match(graph.filter, /atrim=duration=4\.5/);
    assert.doesNotMatch(graph.filter, /a=0/);
    assert.equal(clipsNeedAudioNormalize(graph ? [
      clip({ durationSec: 5 }),
      clip({ durationSec: 4.5, hasAudio: false, sampleRate: 0, channels: 0 }),
    ] : []), true);
  });

  it("offsets a two-clip crossfade from the real duration", () => {
    assert.deepEqual(xfadeOffsets([5], 0.25), []);
    assert.deepEqual(xfadeOffsets([5, 8], 0.25), [4.75]);
    const graph = buildStitchFilterGraph(
      [clip({ durationSec: 5, sampleRate: 44100 }), clip({ durationSec: 8, sampleRate: 44100 })],
      0.25,
    );
    assert.ok(graph);
    assert.equal(graph.fadeSec, 0.25);
    assert.match(graph.filter, /xfade=transition=fade:duration=0\.25:offset=4\.75\[v\]/);
    assert.match(graph.filter, /acrossfade=d=0\.25/);
    assert.match(graph.filter, /sample_rates=44100/);
    assert.doesNotMatch(graph.filter, /offset=4\[/);
    assert.doesNotMatch(graph.filter, /a=0/);
  });

  it("chains xfade for 3+ clips and mixes audio with silence", () => {
    const clips: ClipAudioProbe[] = [
      clip({ durationSec: 5, sampleRate: 48000, channels: 2 }),
      clip({ durationSec: 6, hasAudio: false, sampleRate: 0, channels: 0 }),
      clip({ durationSec: 4, sampleRate: 48000, channels: 1 }),
    ];
    assert.deepEqual(xfadeOffsets([5, 6, 4], 0.5), [4.5, 10]);
    const graph = buildStitchFilterGraph(clips, 0.5);
    assert.ok(graph);
    assert.equal(graph.fadeSec, 0.5);
    assert.match(graph.filter, /offset=4\.5\[vx1\]/);
    assert.match(graph.filter, /offset=10\[v\]/);
    assert.match(graph.filter, /\[ax1\]\[a2\]acrossfade/);
    assert.match(graph.filter, /anullsrc=channel_layout=stereo:sample_rate=48000,atrim=duration=6/);
    assert.equal(graph.filter.split("xfade=").length - 1, 2);
    assert.equal(graph.filter.split("acrossfade=").length - 1, 2);
    assert.equal(clipsNeedAudioNormalize(clips), true);
    assert.equal(
      clipsNeedAudioNormalize([
        clip({ durationSec: 5 }),
        clip({ durationSec: 5 }),
      ]),
      false,
    );
  });

  it("drops a crossfade that does not fit the shortest clip", () => {
    assert.equal(effectiveCrossfadeSec([0.2, 0.3], 0.25), 0);
    assert.equal(effectiveCrossfadeSec([5, 4, 6], 0.25), 0.25);
    const graph = buildStitchFilterGraph(
      [
        clip({ durationSec: 0.2, hasAudio: false, sampleRate: 0, channels: 0 }),
        clip({ durationSec: 0.3, hasAudio: false, sampleRate: 0, channels: 0 }),
        clip({ durationSec: 0.4, hasAudio: false, sampleRate: 0, channels: 0 }),
      ],
      0.25,
    );
    assert.ok(graph);
    assert.equal(graph.fadeSec, 0);
    assert.match(graph.filter, /concat=n=3:v=1:a=1/);
    assert.equal(graph.filter.split("anullsrc=").length - 1, 3);
    assert.match(graph.filter, /sample_rate=48000/);
  });

  it("parses ffmpeg -i banners for duration and audio", () => {
    const mixed = parseFfmpegProbe(`
Input #0, mov,mp4, from 'a.mp4':
  Duration: 00:00:05.04, start: 0.000000, bitrate: 400 kb/s
  Stream #0:0(und): Video: h264 (High), yuv420p, 720x1280, 24 fps
  Stream #0:1(und): Audio: aac (LC), 44100 Hz, stereo, fltp, 128 kb/s
`);
    assert.ok(mixed);
    assert.equal(mixed.durationSec, 5.04);
    assert.equal(mixed.hasAudio, true);
    assert.equal(mixed.sampleRate, 44100);
    assert.equal(mixed.channels, 2);
    assert.equal(mixed.width, 720);
    assert.equal(mixed.height, 1280);
    const silent = parseFfmpegProbe(`
  Duration: 00:01:02.50, start: 0.000000
  Stream #0:0: Video: h264, yuv420p, 64x64
`);
    assert.ok(silent);
    assert.equal(silent.hasAudio, false);
    assert.equal(silent.durationSec, 62.5);
    assert.equal(silent.width, 64);
    assert.equal(silent.height, 64);
    const mono = parseFfmpegProbe(`
  Duration: 00:00:04.00, start: 0.000000
  Stream #0:1: Audio: aac, 48000 Hz, mono, fltp
`);
    assert.equal(mono?.channels, 1);
    assert.equal(parseFfmpegProbe("no duration here"), null);
  });
});

describe("fitted library stitch", () => {
  const clip = (partial: Partial<ClipAudioProbe> & Pick<ClipAudioProbe, "durationSec">): ClipAudioProbe => ({
    hasAudio: true,
    sampleRate: 48000,
    channels: 2,
    ...partial,
  });

  it("scales and pads to the first frame and hard-cuts with audio", () => {
    assert.deepEqual(evenFrameSize(1919, 1080), { width: 1918, height: 1080 });
    assert.equal(ffmpegProgressRatio("out_time_ms=500000\nout_time_ms=1500000\n", 3), 0.5);
    const graph = buildStitchFilterGraph(
      [
        clip({ durationSec: 2, width: 64, height: 64 }),
        clip({ durationSec: 2, width: 96, height: 54, hasAudio: false, sampleRate: 0, channels: 0 }),
      ],
      0.25,
      { width: 64, height: 64 },
    );
    assert.ok(graph);
    assert.equal(graph.fadeSec, 0);
    assert.match(graph.filter, /scale=64:64:force_original_aspect_ratio=decrease/);
    assert.match(graph.filter, /pad=64:64:\(ow-iw\)\/2:\(oh-ih\)\/2:color=black/);
    assert.match(graph.filter, /concat=n=2:v=1:a=1/);
    assert.match(graph.filter, /anullsrc=/);
    assert.doesNotMatch(graph.filter, /xfade=/);
  });

  it("pads a wider clip to the first clip's size and keeps audio", async (t) => {
    const avail = await isFfmpegAvailable();
    if (!avail.ok) {
      t.skip("ffmpeg binary is not installed in this environment");
      return;
    }
    const dir = await mkdtemp(join(tmpdir(), "gen-ff-fit-"));
    try {
      const wide = join(dir, "wide.mp4");
      const square = join(dir, "square.mp4");
      await run(avail.bin, [
        "-y", "-f", "lavfi", "-i", "color=c=red:s=64x64:d=0.4",
        "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000:duration=0.4",
        "-shortest", "-pix_fmt", "yuv420p", square,
      ]);
      await run(avail.bin, [
        "-y", "-f", "lavfi", "-i", "color=c=blue:s=96x54:d=0.4",
        "-pix_fmt", "yuv420p", wide,
      ]);
      const ratios: number[] = [];
      const stitched = await concatMp4s(
        [await readFile(square), await readFile(wide)],
        { fitToFirst: true, onProgress: (ratio) => ratios.push(ratio) },
      );
      assert.ok(stitched.length > 100);
      const probed = join(dir, "fit.mp4");
      await writeFile(probed, stitched);
      const info = await new Promise<string>((resolve, reject) => {
        const child = spawn(avail.bin, ["-hide_banner", "-i", probed], { stdio: ["ignore", "pipe", "pipe"] });
        let err = "";
        child.stderr.on("data", (d: Buffer) => { err += d.toString("utf8"); });
        child.on("error", reject);
        child.on("close", () => resolve(err));
      });
      const size = parseFfmpegProbe(info);
      assert.equal(size?.width, 64);
      assert.equal(size?.height, 64);
      assert.match(info, /Audio:/);
      assert.ok(size && size.durationSec > 0.6, `duration ${size?.durationSec}`);
      if (ratios.length) assert.ok(ratios[ratios.length - 1] > 0);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe("slow-mo labels", () => {
  it("uses playbackRate 0.5 only when remux did not land", () => {
    assert.equal(slowMoLabel(true), "0.5× slow-mo");
    assert.equal(playbackRateForSlowMo(true, false), 0.5);
    assert.equal(playbackRateForSlowMo(true, true), 1);
    assert.equal(playbackRateForSlowMo(false, false), 1);
  });
});

describe("ffmpeg remux + concat", () => {
  it("remuxes 0.5× and concats two tiny clips when ffmpeg is on PATH", async () => {
    const avail = await isFfmpegAvailable();
    if (!avail.ok) {
      assert.ok(avail.error);
      return;
    }
    const dir = await mkdtemp(join(tmpdir(), "gen-ff-test-"));
    try {
      const a = join(dir, "a.mp4");
      const b = join(dir, "b.mp4");
      await run(avail.bin, [
        "-y",
        "-f",
        "lavfi",
        "-i",
        "color=c=red:s=64x64:d=0.5",
        "-pix_fmt",
        "yuv420p",
        a,
      ]);
      await run(avail.bin, [
        "-y",
        "-f",
        "lavfi",
        "-i",
        "color=c=blue:s=64x64:d=0.5",
        "-pix_fmt",
        "yuv420p",
        b,
      ]);
      const slow = await remuxSlowMo(await readFile(a));
      assert.ok(slow.length > 100);
      const stitched = await concatMp4s([await readFile(a), await readFile(b)]);
      assert.ok(stitched.length > 100);
      const copied = await concatMp4sCopy([await readFile(a), await readFile(b)]);
      assert.ok(copied.length > 100);
      const withAudio = join(dir, "tone.mp4");
      const silent = join(dir, "silent.mp4");
      const third = join(dir, "third.mp4");
      await run(avail.bin, [
        "-y",
        "-f",
        "lavfi",
        "-i",
        "color=c=red:s=64x64:d=0.6",
        "-f",
        "lavfi",
        "-i",
        "sine=frequency=440:sample_rate=48000:duration=0.6",
        "-shortest",
        "-pix_fmt",
        "yuv420p",
        withAudio,
      ]);
      await run(avail.bin, [
        "-y",
        "-f",
        "lavfi",
        "-i",
        "color=c=blue:s=64x64:d=0.8",
        "-pix_fmt",
        "yuv420p",
        silent,
      ]);
      await run(avail.bin, [
        "-y",
        "-f",
        "lavfi",
        "-i",
        "color=c=green:s=64x64:d=0.5",
        "-f",
        "lavfi",
        "-i",
        "sine=frequency=880:sample_rate=44100:duration=0.5",
        "-shortest",
        "-pix_fmt",
        "yuv420p",
        third,
      ]);
      const buffers = [await readFile(withAudio), await readFile(silent), await readFile(third)];
      const faded = await concatMp4s(buffers, { crossfadeSec: 0.1 });
      const plain = await concatMp4s(buffers);
      const copiedMix = await concatMp4sCopy(buffers);
      for (const out of [faded, plain, copiedMix]) {
        assert.ok(out.length > 100);
        const probed = join(dir, `probe-${out.length}.mp4`);
        await writeFile(probed, out);
        const info = await new Promise<string>((resolve, reject) => {
          const child = spawn(avail.bin, ["-hide_banner", "-i", probed], { stdio: ["ignore", "pipe", "pipe"] });
          let err = "";
          child.stderr.on("data", (d: Buffer) => {
            err += d.toString("utf8");
          });
          child.on("error", reject);
          child.on("close", () => resolve(err));
        });
        assert.match(info, /Audio:/, "stitched clip should keep an audio stream");
        assert.match(info, /Duration:/);
      }
      const last = await extractLastFrame(await readFile(b));
      assert.ok(last.length >= 8);
      assert.equal(last[0], 0x89);
      assert.equal(last[1], 0x50);
      assert.equal(last[2], 0x4e);
      assert.equal(last[3], 0x47);
      await writeFile(join(dir, "out.mp4"), stitched);
      await writeFile(join(dir, "last.png"), last);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
