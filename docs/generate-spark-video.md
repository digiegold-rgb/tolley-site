# Spark scene rendering

Motion 2 offers explicit Spark, Modal and fal buttons. Existing queues default to fal until the owner chooses a renderer. Selection is saved before starting; it preserves completed clips and approvals. Spark has no cloud render fee, and never falls back to fal or Modal. Local electricity and machine time still apply. Unsupported existing draft settings are shown beside the renderer controls; the owner can explicitly convert unrendered clips to the supported settings.

Spark uses the existing ComfyUI service at 127.0.0.1:8190. The installed Wan 2.2 I2V high/low FP8 weights, UMT5 encoder, Wan VAE, and LightX2V four-step adapters produce five-second 720p silent clips. This is a different inference configuration from the Modal H100 base-model path; quality and timing must be evaluated independently. Cinema and Motion 1 retain their existing providers.

The web application writes a `spark-wan-i2v` child to the existing database. The local longform worker checks the ComfyUI queue, submits one local job at a time, stores its prompt receipt in the existing receipt field, and collects the MP4 into the existing private media store. It then extracts the continuity frame and updates Review clips. No public ComfyUI endpoint or new browser credential is required.

A separate readiness heartbeat is written only by the updated local worker. The web API rejects local starts if that heartbeat is missing, failed, or older than five minutes. The GPU is shared with other Spark workloads; the worker waits while ComfyUI is busy. A paused background run may finish its already submitted scene, but does not submit subsequent scenes.

The worker commits its claim before submission. A failed or uncertain submission stops for review and never automatically retries. Collection/storage failures retain the receipt and retry collection only. Local ComfyUI outputs are retained so a storage failure does not discard completed work. Polling local jobs on Vercel reads the database and never invokes a cloud provider. Updating the app alone is insufficient: deploy the matching worker checkout at `~/tolley-generate-live` too.

Tests: `tests/generate-spark-worker.ts` exercises serial claims, pending work, receipt retention, failed storage, uncertain submission and readiness in the isolated test database. `tests/generate-spark-browser.mjs` verifies mobile selection, persistence, unchanged approvals, zero cloud estimates, offline blocking, and duplicate submission reuse. Both tests avoid real paid providers. A separate synthetic local render validates the model workflow.
