import { NextResponse } from "next/server";

import { requireGenerateLibrary } from "@/lib/generate-library-auth";
import { lady2RefManifest } from "@/lib/generate-lady2-refs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

/**
 * GET /api/generate/refs/lady2
 *
 * Owner + library gate. Returns gated paths only — never the Spark or Blob
 * location, and never a public URL.
 */
export async function GET() {
  const gate = await requireGenerateLibrary();
  if (!gate.ok) return gate.response;
  return NextResponse.json(lady2RefManifest());
}
