# Generate guided creation — December 8, 2026

Motion 2 uses Wan 3.0 on fal for video generation. The Spark background worker downloads outputs, extracts continuity frames and exports approved clips. This is image-to-video, not face replacement or 4K upscaling. The new director instructions avoid inventing a replacement identity; likeness still requires review.

Guided planning extends `/api/generate/chat` with `scenePlan: true` and `targetSeconds`. It requires Generate admin access and returns `scenePlan.scenes` containing prompt/seconds pairs. Durations must be whole seconds from 2–30 and total the target. The plan is a local draft until saved; no paid generation occurs during planning. Existing text chat remains compatible.

Scene edits invalidate dependent downstream results and exports while preserving original jobs. Default duration affects new scenes only; applying it to existing scenes is explicit. Estimates use the actual scene durations and resolutions. Audio defaults to silent.

The selected clip and final export share one compact player. In-flight polling preserves its DOM node and ignores stale responses; unsaved edits block queue refreshes. Original-quality media remains the download. Export reuse checks the content fingerprint and verifies the saved output exists before reuse.

No schema migration. Export fingerprints and scene metadata use existing JSON fields. Deploy the same release checkout to the Spark worker after the web release so export reuse is active in background exports. Never switch the worker while a service invocation is running. Do not automatically resume historical failed runs or perform paid acceptance tests without an approved budget.

Validation: focused longform, planning and budget tests; `tests/generate-guided-browser.mjs` against localhost with mocked APIs; isolated database `tests/generate-background.ts`; `tests/generate-export-reuse.ts` on localhost:55479/tolley_generate_test with synthetic clips and a mocked media store. Full typechecking and production build remain release gates.
