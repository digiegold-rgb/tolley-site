# LTX-2.5 on Spark

The local runtime is `~/ltx25-runtime`, with the six official components in
`~/ltx25-models`. Code and model revisions are pinned in `ops/ltx25/runtime.py`.
The Hugging Face account must have access to Lightricks/LTX-2.5. Credentials stay
in the host's Hugging Face configuration, never in the website or repository.

## Runtime and verification

Use Python 3.12 and the CUDA 13.0 PyTorch packages in `ops/ltx25/constraints.txt`.
Install torch/torchvision/torchaudio from the official cu130 index first, then
install the two local LTX packages with `uv pip install --no-sources` and that
constraints file. `runtime-freeze.txt` records the installed dependency versions.
Upstream's default CUDA 13.2/natten environment is not this machine's validated
configuration. Do not change its driver or existing ComfyUI environments.

Run `ops/ltx25/download.py` with the runtime Python to resume and SHA256-verify
the exact model files. It requires a 50 GiB disk reserve. `runtime.py` checks the
component sizes, verification manifest, runtime revision and free space.

December 9 validation: the nine-frame 768×512 diagnostic completed in 2m29s;
the 121-frame 1280×768 landscape render completed in 4m34s. Both contained H.264
video and AAC audio and passed full FFmpeg decoding. The process had a 20 GiB
memory ceiling and zero swap; Qwen remained running. These are individual
measurements, not latency guarantees. Portrait image-to-video completed in 4m20s; its final silent MP4 is exactly five seconds at 720×1280. The pipeline uses disk offload, FP8 cast,
and the Triton DiffVAE fallback. PyTorch emits a GB10 architecture warning;
cuSPARSELt has an SBSA wheel tag which uv flags, but its ARM64 library loads.

## Jobs and rollout

`GENERATE_LTX25_ENABLED=1` is required in both the web and worker environments.
The worker also requires `~/ltx25-validation/enabled.json`, with `ready: true`
and `code_revision` / `model_revision` matching the pinned revisions. Create
that marker only after completing real render and integration acceptance.
The web checks a five-minute worker heartbeat and rejects starts while offline.

LTX has distinct `spark-ltx25-t2v` and `spark-ltx25-i2v` recipes. Motion 2 stores
`video_model: "ltx-2.5-distilled"` separately from `provider: "spark"`; historical
queues keep Wan. Submission IDs are committed before launch. Local files live
under private `~/ltx25-jobs/<jobId>` directories. Storage failures retry collection,
not generation. Missing results from inactive services stop for review.

Admission shares the existing Spark database lock, waits for ComfyUI queues,
releases idle ComfyUI model caches only when an LTX job is waiting,
and requires 24 GiB available memory. Each render has a 20 GiB memory limit,
no swap, and a 30-minute timeout. This validated baseline does not interrupt
Qwen or invoke the old creator switcher (which also stops trading services).
Automatic Qwen unloading/restoration is not implemented by this baseline.

Outputs are cropped to 1280×720 or 720×1280 and trimmed to five seconds. Audio
defaults off. End images, square aspect, other durations and slow motion are
rejected. Outputs use the existing private store, library gate and continuity
frame/export pipeline. No public GPU endpoint or paid fallback is introduced.

Deploy matching web and worker checkouts, changing the worker only between
service invocations. Disable the web flag to stop new submissions; let an
already running job finish and collect it before disabling the worker flag.
Retain local receipts and outputs during rollback.

## Optional local add-ons

Text-to-video, image-to-video, and Motion 2 scenes that use LTX can opt into
add-ons installed on the Spark NAS. The default remains the stock Gemma encoder
and no LoRA. The private Generate control is labeled "LTX add-ons":

- Stock encoder (default)
- Abliterated encoder + NSFW LoRA, the setup that tested best
- Abliterated encoder only
- NSFW LoRA only

The choice is stored on the job as `addons` (`off`, `both`, `encoder`, or `lora`)
and copied into that job's `input.json`. Result collection does not rewrite the
card. A Motion 2 retry creates a new clip from the control's current value; the
earlier job row keeps the setup it was submitted with. The job and its local
`result.json` both record the setup name.

NSFW LoRA strength is a separate number from 0 to 1, in steps of 0.05 on the
slider. New jobs default to 0.4. Quick picks are Tease 0.4, Spicy 0.7, and Full
1.0. The control is shown only when the add-on mode includes the LoRA (`lora` or
`both`). Text to Video and Image to Video each store one `lora_strength`. Each
Motion 2 scene stores its own `ltx_lora_strength`, so scene 1 can be 0.3 while
scene 2 is 0.6. The server clamps the number into 0–1. The worker passes it as
`--lora <path> <strength>`. A job with no `lora_strength` still renders at 1.0,
which is what the worker did before this control existed.

Image to Video, and each Motion 2 scene that has a starting image, can set image
strength from 0.5 to 1.0. The default is 0.8, the value the pipeline already
used. The worker keeps the frame index at 0 and passes `--image <path> 0 <strength>`.
A job with no `image_strength` stays at 0.8. This is the existing positional
argument, clamped, so it does not change the model pack or the frame the clip
starts on.

Smooth motion is on by default for a new LTX clip. The checkbox is stored as
`smooth_motion`. When it is true, the worker appends `Slow, smooth movement. Static camera.`
to the prompt it sends the pipeline, unless the prompt already talks about pace
or camera movement. The prompt saved on the job, and the text in the box, stay
as typed. Jobs with no `smooth_motion` flag, including clips rendered before
this checkbox, are not rewritten. A Motion 2 scene that already has a job and
no stored flag shows the box off so a retry does not add the line by surprise.

Prompt enhancement is not offered. The pinned runtime (`c3a7efb`, LTX-2 1.6.3)
has `--enhance-prompt`, but this Spark encodes with the Gemma 4 split text
encoder. That file is encode-only. The pipeline then requires a second
generative Gemma instruct checkpoint via `--prompt-enhancer-gemma-root` (Gemma
4 E2B-it). That file is not one of the six validated components, would have to
be downloaded, and would load another large model under the 20 GiB render cap.
The toggle is omitted until that checkpoint is installed and checked offline.

The worker checks each requested file before diffusion. A missing file or a
SHA-256 mismatch fails the job. It does not fall back to the stock encoder or
skip the LoRA.

- Encoder: `/mnt/nas-ssd/ltx25-addons/text_encoders/gemma4-12b-heretic-with-proj-ltx-2.5-bf16.safetensors`
  sha256 `3879fe2fce5b71e41204870b8950c8e1c3318ce63e3a31dee8f563f9ec29bd4f`
  (`--text-encoder-path`)
- LoRA: `/mnt/nas-ssd/ltx25-addons/loras/nsfw-helper-multi-concept-experimental-ltx-2.3.safetensors`
  sha256 `73f3d7786d2e2d8ecf5cd474da2694d2731424be29b0bd6c98f2d0c8acb898c2`
  (`--lora <path> <strength>`, 1.0 when the job has no strength)

The first add-on render hashes the file and caches size, mtime, and digest under
`~/ltx25-validation`. Later jobs reuse that receipt until the file changes. No
environment variable is required while the files stay at those paths.
`LTX25_ADDONS_ROOT` overrides the directory only if the mount moves.

The Spark worker heartbeat advertises `addons: true` after this checkout is
running. The website refuses a non-stock setup until that heartbeat is fresh,
so an older worker cannot drop the field and render the stock pipeline. Stock
jobs do not wait for the flag. These options stay on the private `/generate`
studio. They are not part of the public `/animate` product.

Deploy this checkout to the Spark working tree (`/home/jelly/tolley-generate-live`)
only while `generate-longform.service` is idle and no `ltx25-*.service` render
is active. The timer starts the next tick on its own. Do not kill a running
render to pick up the change. The website can deploy before or after that
checkout update; the add-on control stays unavailable until the new worker has
checked in. Leave `GENERATE_LTX25_ENABLED` as it is.

`generate-longform.service` is a one-shot started by `generate-longform.timer`.
A new tick reads the checkout, including `lib/generate-ltx25.ts` (so `input.json`
keeps `lora_strength`, `image_strength`, and `smooth_motion`) and
`ops/ltx25/runtime.py` (the `--lora` strength, `--image` strength, and the
smooth-motion sentence). No manual restart is required once the service is
idle. Do not restart a running `ltx25-*.service`; that process already loaded
the previous `runtime.py`. The files under `ops/ltx25` this change edits are
`runtime.py`, `render_job.py`, and `test_runtime.py`. The strength is only
applied if the TypeScript that writes `input.json` is the same checkout.

## Checks

- Python: `python3 -m unittest discover -s ops/ltx25 -p 'test_*.py'`.
- Card/media tests: `node --import tsx --test lib/generate-ltx25.test.ts lib/generate-video-provider.test.ts`.
- Isolated DB: `tests/generate-ltx25-worker.ts`, `tests/generate-spark-worker.ts`, and `tests/generate-background.ts`.
- Release: production TypeScript config, build, browser selection/playback, private media gates, and a mixed-model Motion 2 export.

## Resolution controls and longer projects (v1.99)

The worker heartbeat publishes validated `resolution:seconds` profiles from
`~/ltx25-validation/enabled.json`. The API rejects other profiles and the UI
shows them as unavailable. This is a local capability list, not the hosted LTX
API's maximum. Never enable a profile solely from the hosted support matrix.
Offered pairs are 720p at 5, 10, 15, or 20 seconds, and 1080p or 2K at 5 or 10
seconds. Anything else is locked in the UI and rejected by the API and the
worker. Native 1080p renders at 1920×1088 then crops to 1920×1080. 720p,
1080p, and 2K also offer 16:9. Wide 720p renders 1280×768 and crops to
1280×720. Wide 1080p renders 1920×1088 and crops to 1920×1080. Wide 2K renders
2560×1472 and crops to 2560×1440. Portrait swaps those pairs, so a vertical 2K
file is 1472×2560 cropped to 1440×2560. The frame is not part of the size
profile: `2k:5` and `2k:10` accept either shape, and both lengths are big jobs.
The old 4K and 4K-upscale
options are gone. Frame count is `24 * seconds + 1`; the
final file trims to the requested duration.

Big jobs are 2K at either length, 1080p at 10 seconds, and 720p at 15 or 20
seconds. The worker pauses `generate-longform.timer`, stops the `vllm_qwen38`
container when it is running, and requires 80 GiB of available memory. The
render unit uses MemoryMax=110G, no swap, and a 3600 second runtime cap. A
watchdog stops that render if free memory falls below 10 GiB. Qwen and the
timer are restored when the job finishes or cannot start. Small jobs keep the
20G / 1800 second path and leave Qwen running. Update
`~/ltx25-validation/enabled.json` to the new profiles before those sizes can
run. Do that while no `ltx25-*` unit is active.

The pinned Gemma tokenizer reads at most 1,024 tokens. `prompt_check.py` counts
with the embedded tokenizer without loading the weights. Oversized prompts
fail before GPU work rather than being silently truncated. Aim for 4–8 focused
sentences per shot; the 8,000-character input allowance is not a token guarantee.
Motion 2 retains its 5,000-character per-scene input limit.

Projects allow 120 scenes and 1,200 seconds. These are application bounds;
storage, file size and execution time can require smaller projects. Generation
is sequential. Saved clips keep their settings when defaults change; applying
settings affects only unrendered scenes. Editing a saved scene still detaches
its dependent continuation, as before.

Set `GENERATE_LOCAL_EXPORT_FILES=1` in the Spark worker environment. The local
export stages private inputs on disk, normalizes timestamps/audio, scales mixed
sizes to the largest clip size, concatenates and streams the result to private
storage. The worker service needs `TimeoutStartSec=1800`; export locks allow the
same interval. Direct HTTP export rejects larger/high-resolution projects in
favor of background export. Storage accepts MP4s up to 8 GiB while preserving
50 GiB free. Roll out `spark/generate-store/quickgen_routes.py` to QuickGen's
`generate_store_routes.py` and restart QuickGen only while its jobs are idle.

December 9 acceptance so far: native landscape 720p/10s, 1080p/5s and the 4K upscale/5s
passed full decoding. The native render took approximately seven minutes with
Qwen running. A 120-scene mixed-size/frame-rate/audio export retained its exact
planned duration within container rounding and passed decoding. The deployment
record under `~/ltx25-validation` records the final enabled profiles and results.

Native 4K/5s failed the decoder's automatic memory-budget preflight on the
shared Spark, before diffusion began. Keep `4k:5` absent from the enabled
profiles. Validated profiles for this release: `720p:5`, `720p:10`, `1080p:5`,
and `4k-upscaled:5`. The 720p/10s render took approximately six minutes; exact
latency depends on load. Qwen remains online.
