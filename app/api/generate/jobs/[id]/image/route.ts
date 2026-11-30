import { NextRequest, NextResponse } from "next/server";

import { requireGenerateLibrary } from "@/lib/generate-library-auth";
import { inferMediaContentType, readableToBuffer, serveMediaBytes } from "@/lib/generate-media";
import { parseJobImageIndex } from "@/lib/generate-output";
import { fetchStoredJobImage } from "@/lib/generate-output-persist";
import { prisma } from "@/lib/prisma";
import { streamSparkOutput } from "@/lib/generate-video-stream";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

type Ctx = { params: Promise<{ id: string }> };

/**
 * GET /api/generate/jobs/:id/image?i=0
 *
 * Library-gated still + clip delivery (generate admin + library PIN cookie).
 * Studio/gallery must use this route — never a public Vercel Blob CDN URL.
 * Motion / T2V / I2V clips are `video/mp4` with Range so `<video controls>`
 * can seek. Failures are 404 so unauth / PIN-locked callers do not learn
 * whether a job id exists.
 */
export async function GET(req: NextRequest, ctx: Ctx) {
  const gate = await requireGenerateLibrary({ hide: true });
  if (!gate.ok) return gate.response;

  const { id } = await ctx.params;
  const index = parseJobImageIndex(req.nextUrl.searchParams.get("i"));
  if (index == null) {
    return NextResponse.json({ error: "i query (image index) required" }, { status: 400 });
  }

  const row = await prisma.generateJob.findUnique({ where: { id } });
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const stored = row.outputUrls[index];
  if (!stored) return NextResponse.json({ error: "Not found" }, { status: 404 });

  try {
    const streamed = await streamSparkOutput(id, stored, req.headers.get("range"), req.nextUrl.searchParams.get("download") === "1");
    if (streamed) return streamed;
    const image = await fetchStoredJobImage(id, stored);
    const buf = await readableToBuffer(image.body);
    const contentType = inferMediaContentType({
      stored,
      fetchedType: image.contentType,
      body: buf,
    });
    const served = serveMediaBytes({
      body: buf,
      contentType,
      rangeHeader: req.headers.get("range"),
    });
    return new NextResponse(new Uint8Array(served.body), {
      status: served.status,
      headers: { ...served.headers, ...(req.nextUrl.searchParams.get("download") === "1" ? { "Content-Disposition": `attachment; filename="tolley-${id.replace(/[^a-zA-Z0-9_-]/g, "")}.mp4"` } : {}) },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message.slice(0, 300) }, { status: 502 });
  }
}
