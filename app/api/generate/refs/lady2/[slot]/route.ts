import { NextRequest, NextResponse } from "next/server";

import { requireGenerateLibrary } from "@/lib/generate-library-auth";
import { isLady2RefSlot } from "@/lib/generate-lady2-refs";
import { fetchConfiguredLady2Ref } from "@/lib/generate-lady2-refs-server";
import { readableToBuffer } from "@/lib/generate-media";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

type Ctx = { params: Promise<{ slot: string }> };

/**
 * GET /api/generate/refs/lady2/:slot
 *
 * Streams one Lady 2 identity still. Owner + library gate. Bytes come from
 * Spark (bearer) or private Blob. The response is not a public CDN URL.
 */
export async function GET(_req: NextRequest, ctx: Ctx) {
  const gate = await requireGenerateLibrary({ hide: true });
  if (!gate.ok) return gate.response;

  const { slot } = await ctx.params;
  if (!isLady2RefSlot(slot)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  try {
    const image = await fetchConfiguredLady2Ref(slot);
    const buf = await readableToBuffer(image.body);
    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type": image.contentType || "application/octet-stream",
        "Content-Length": String(buf.length),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message.slice(0, 300) }, { status: 502 });
  }
}
