# Background longform release — November 30, 2026

Motion 2 now persists approved runs separately from the editable video project. The Spark user timer `generate-longform.timer` checks every 20 seconds. A closed browser does not stop progress. The timer processes only explicitly queued run records; historical drafts are never enrolled automatically.

## Execution and recovery

- `GenerateJob` recipes `generate-longform-run` and `generate-longform-worker` hold execution state and heartbeat; no schema migration. They are excluded from the media gallery.
- PostgreSQL advisory transaction locks serialize queue mutations across the API and worker. Provider submissions commit independently and are never replayed by transaction retries. Each submission gets an estimated-cost reservation before the external call; mixed resolutions are priced per clip.
- A worker crash leaves a run held for review after ten minutes. Ambiguous submissions are not automatically retried. A reservation is not an invoice or proof of a charge.
- Pause stops subsequent worker steps. A previously submitted clip can still finish at fal; resume collects it. It does not cancel or refund a provider job.
- Finished clips stop in review. Every clip must be approved before an explicit background export. The worker performs FFmpeg stitching on Spark, saves the output privately, and exposes an authenticated download.
- Older browser polling no longer performs timeout recovery for a managed project. Manual single-clip actions remain available when the background run is stopped.

## Local deployment

The service reads `/home/jelly/.config/tolley-generate/worker.env` (0600). It contains only the existing database, fal and storage credentials, plus the loopback storage URL. The working directory is `/home/jelly/tolley-generate-live`, currently pointing to the dedicated release checkout. Keep that checkout and its dependencies available; do not delete it when cleaning worktrees.

The active storage server is `/home/jelly/quickgen/quickgen_api.py`, user service `quickgen-api.service`, port 8098. Its prior handler capped uploads at 25 MiB and saved MP4 bytes with a PNG extension. The versioned `spark/generate-store/quickgen_routes.py` replaces only those two storage routes. It streams authenticated uploads to temporary files, enforces a 1 GiB limit, validates media signatures, and atomically installs each output. Existing incorrectly named MP4s remain readable. A backup of the prior server is `/home/jelly/quickgen/backups/20261130-longform/quickgen_api.py`.

The web media route streams Spark output and forwards byte ranges rather than buffering a whole movie in a serverless response. Generate-admin and library-PIN gates remain required.

## Acceptance evidence

- Unit suites exercise longform plans, budget reservations, provider retry holds, FFmpeg audio preservation, extraction and private media streaming.
- `tests/generate-background.ts` requires the isolated `tolley_generate_test` database. It verifies concurrent workers, last-frame handoff, pause/resume, completion into review, and no blind retry after an ambiguous provider response.
- `tests/generate-background-browser.mjs` requires the local test server and test-only credentials. It checks authentication, origin protection, missing-budget rejection, queue persistence across closing the page, pause and mobile overflow.
- Production synthetic export `generate-export-acceptance-20261130`: three local 15-second 720p clips, including one without audio, exported to a 60,376,722-byte H.264/AAC file. FFprobe reports 45.057333 seconds; complete decoding passes. Private storage range read returns HTTP 206.
- Production AI acceptance `generate-acceptance-20261130-45s` stopped at the first provider operation. fal returned HTTP 403: exhausted balance. No successful new AI clip is claimed. A $1.50 estimate was reserved before submission; that is not a bill. After funding fal, explicitly review/reset the failed clip and approve a new run; do not silently restart it.

## Modal credits

Modal Starter advertises $30/month in compute credits. On November 30 the connected workspace billing summary reported $0 billed and approximately $6.21 deployed-app usage offset by credits (storage separately offset by its free allowance). The existing daily `housing-hub.timer` and weekly city rotation through `listings-video.timer` already call the deployed `kc-housing-voice` app. The listing jobs still depend on an approved working data source. There is no dedicated monthly spend-down task, and none was added. Modal credits do not pay fal charges. These figures are a dated billing snapshot, not a hard future budget or verified remaining credit balance.

## Rollback

Stop the longform timer before rolling back web code. This preserves queued and completed records without new submissions. Keep the compatible storage fix. Restoring the PNG-only storage server would reintroduce the export-size and content-type failures.
