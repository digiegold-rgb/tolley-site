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

## Checks

- Python: `python3 -m unittest discover -s ops/ltx25 -p 'test_*.py'`.
- Card/media tests: `node --import tsx --test lib/generate-ltx25.test.ts lib/generate-video-provider.test.ts`.
- Isolated DB: `tests/generate-ltx25-worker.ts`, `tests/generate-spark-worker.ts`, and `tests/generate-background.ts`.
- Release: production TypeScript config, build, browser selection/playback, private media gates, and a mixed-model Motion 2 export.
