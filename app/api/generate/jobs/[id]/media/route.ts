/**
 * GET /api/generate/jobs/:id/media?i=0
 *
 * Alias of the gated image route. Same library PIN gate, same bytes — named so
 * `<video src>` is obviously a media URL. Serves video/mp4 with Range.
 */

export { GET } from "../image/route";
export const dynamic = "force-dynamic";
export const maxDuration = 120;
export const runtime = "nodejs";
