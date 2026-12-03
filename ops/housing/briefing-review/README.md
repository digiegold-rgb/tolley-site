# Daily market briefing release gate

These files mirror the Spark housing-hub market briefing worker. Its ordinary invocation prepares local media using the installed housing-hub research and voice modules. A prepare run reports the SHA-256 hashes once the renderer has recorded complete narration provenance. The quality checks use ffmpeg and ffprobe.

Publishing requires a private owner decision at `~/housing-hub/state/briefing-review/YYYY-MM-DD.json`, readable and writable only by its owner. The decision records `reviewer` (Jared Tolley), `decision` (publish), `reviewedAt` (timezone-bearing timestamp), `destinations` (the ordered pair `youtube:kchomes`, `tolley.io/housing`), and the exact `hashes` object for the reviewed package. The application has no command that issues an approval. The owner watches the exact artifact and checks its sources before making that decision.

Before either release destination, the worker verifies the prepared video, script, poster, source packet, render proof and publication metadata against the approved hashes. The render proof records the Jared-C reference fingerprint and the original narration text of each chunk. Every chunk must match its script text, WAV digest, successful local or Modal voice backend and reference fingerprint. The final MP4 must contain a decodable narration track with mean volume above -48 dBFS. Daily releases require a current local observation. Research articles expire after seven days, weekly mortgage observations after fourteen and local monthly observations after seventy-five days measured from the first of the observation month.

An upload intent is persisted before the YouTube request. A hub retry needs the same approved artifact, its matching upload intent, and a completed receipt with a recognized YouTube URL. Missing provenance, unknown upload responses and legacy receipts stop automatic retries. Preserve receipts during reconciliation.

Run the local regression suite with `python3 -m unittest test_briefing_review` in this directory. Tests use temporary files, synthetic audio/video and local ffmpeg, and forbid outgoing publication calls.
