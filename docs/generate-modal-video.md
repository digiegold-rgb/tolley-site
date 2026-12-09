# Modal video in Generate

Motion 2 has a per-project `provider` selector. Existing projects with no provider field retain `fal`; choosing `modal` applies only to later submissions. Completed clips, approval states, child IDs, and exports remain attached. A mixed project can export both providers' saved MP4s. Cinema remains Seedance/Kling on fal.

The deployed `tolley-generate-video.render` function uses Wan 2.2 base I2V on an H100, the existing immutable ComfyUI image and shared model volume, and no style LoRA. Inputs and outputs are private bytes through the authenticated Modal SDK. The function makes no fal calls. Results are saved to the existing private store and delivered through the library-gated media route.

The initial supported configuration is a five-second, 720p silent scene, using only a starting image. Unsupported duration, resolution, audio or end-image requests fail before submission. Guided Modal plans require five-second scenes. No existing scene is automatically shortened, muted or regenerated when the provider changes.

## Runtime

- Deploy with `modal deploy modal/generate_video.py`.
- Web and background worker both need the existing `MODAL_TOKEN_ID` and `MODAL_TOKEN_SECRET`. No browser credentials or new public worker endpoint.
- The worker accepts one input per container, allows at most two containers, has no automatic paid retries, a 900-second execution timeout, and a 120-second idle window before scaling to zero. It reuses the ComfyUI process between requests. The H100 worker reserves 128 GiB of host RAM for model loading and does not use the inherited L40S CPU block swapping.
- Independent projects can overlap; scenes using a previous scene's last frame still run sequentially.
- Child recipe `modal-wan-i2v` identifies the provider receipt. Polling, stuck-job reconciliation, and background collection route this recipe to Modal. Historical fal receipts keep their original polling path.
- The background run reserves an estimated allowance before submitting. An ambiguous submission stops for review. A failed result download must not trigger regeneration. Refresh the original job to retry collection.
- The displayed $0.80 per scene is a planning allowance, not a quote, invoice, or hard cost ceiling. Modal bills resource time, including startup and idle time. No claim of a speed advantage over fal is made without a matched benchmark.

## Saved previews

`serializeJob` includes a per-output `output_types` list alongside the redacted media URLs. A video at index zero and PNG continuity frame at index one must never both be rendered as videos. Cinema clips must not appear as still images. Historical video jobs with incorrectly named `.png` MP4 storage retain video classification at index zero.

Saved queue links open Motion 2; an explicit `mode` query selects another tab. Queue IDs are bound before background refresh to avoid replacing a linked project with the latest one. Watch buttons select and scroll to the player; preview errors offer retry, open and download without modifying a scene or approval.

## Verification

- `node --import tsx --test lib/generate-video-provider.test.ts` verifies mixed media, provider preservation, supported settings and reservations.
- `tests/generate-background.ts` requires the isolated `tolley_generate_test` database. It verifies provider-specific collection, mixed-provider approvals, duplicate submission prevention and background review.
- `tests/generate-modal-preview-browser.mjs` takes `CHECK_BASE`, `CHECK_QUEUE_ID`, and existing owner credential environment variables. It decodes, plays and seeks every ready clip in WebKit, checks private gates and mobile layout, and confirms unchanged approvals. `CHECK_PROVIDER_EDIT=1` is restricted to the loopback test server.
- A paid smoke render must use a separate synthetic scene and retain its Modal receipt. Do not regenerate an owner's existing work as an acceptance test.
