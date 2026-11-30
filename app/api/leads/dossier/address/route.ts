import { z } from "zod";
/**
 * POST /api/leads/dossier/address — Run dossier research on a raw address
 *
 * Creates a manual listing record if one doesn't exist, then kicks off
 * the dossier pipeline. Returns the job ID for redirect to detail page.
 */

import { NextRequest, NextResponse, after } from "next/server";
import { prisma } from "@/lib/prisma";
import { ownerToolSession } from "@/lib/leads/owner-tool-auth";
import { propertyIdentity } from "@/lib/leads/property-evidence";
import { runDossierPipeline } from "@/lib/dossier/pipeline";

export async function POST(req: NextRequest) {
  const session = await ownerToolSession();
  if (
    !session?.user?.id ||
    req.headers.get("origin") !== new URL(req.url).origin
  ) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = z
    .object({
      address: z.string().trim().min(3).max(250),
      city: z.string().trim().min(2).max(80),
      state: z.enum(["MO", "KS"]),
      zip: z.string().regex(/^\d{5}(?:-\d{4})?$/),
      ownerName: z.string().trim().max(200).optional(),
    })
    .safeParse(await req.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json(
      { error: "Provide a full MO/KS address, city and ZIP" },
      { status: 400 },
    );
  const { address, city, state, zip, ownerName } = parsed.data;

  if (!address?.trim()) {
    return NextResponse.json({ error: "Address is required" }, { status: 400 });
  }

  if (!propertyIdentity({ address: address.trim(), city, state, zip }))
    return NextResponse.json(
      {
        error:
          "Full address, city, state and ZIP are required to avoid matching the wrong property",
      },
      { status: 400 },
    );
  const cleanAddress = address.trim();
  const cleanCity = city?.trim() || "";
  const cleanState = state?.trim() || "MO";
  const cleanZip = zip?.trim() || "";

  // Check if a listing already exists for this address
  const matches = await prisma.listing.findMany({
    where: {
      address: { equals: cleanAddress, mode: "insensitive" },
      zip: cleanZip,
      city: { equals: cleanCity, mode: "insensitive" },
      state: { equals: cleanState, mode: "insensitive" },
    },
    take: 2,
  });
  if (matches.length > 1)
    return NextResponse.json(
      {
        error:
          "Multiple listing records match this address. Open the specific listing dossier to avoid merging different listing histories.",
      },
      { status: 409 },
    );
  let listing = matches[0];

  const cleanOwnerName = ownerName?.trim() || "";

  if (!listing) {
    // Create a manual listing
    const manualMlsId = `MANUAL-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    listing = await prisma.listing.create({
      data: {
        mlsId: manualMlsId,
        address: cleanAddress,
        city: cleanCity,
        state: cleanState,
        zip: cleanZip,
        status: "Manual Lookup",
        source: "manual",
        ...(cleanOwnerName ? { rawData: { ownerName: cleanOwnerName } } : {}),
      },
    });
  } else if (cleanOwnerName) {
    // Update existing listing with owner name if provided
    const existingRaw = (listing.rawData || {}) as Record<string, unknown>;
    if (!existingRaw.ownerName) {
      await prisma.listing.update({
        where: { id: listing.id },
        data: { rawData: { ...existingRaw, ownerName: cleanOwnerName } },
      });
    }
  }

  // Check for existing active dossier job
  const existingJob = await prisma.dossierJob.findFirst({
    where: {
      listingId: listing.id,
      status: { in: ["queued", "running"] },
    },
  });

  if (existingJob) {
    // If the job has been "running" for > 30 min, it's stale — fail it and allow re-run
    const staleMs = 30 * 60 * 1000;
    const isStale =
      existingJob.status === "running" &&
      existingJob.startedAt &&
      Date.now() - existingJob.startedAt.getTime() > staleMs;

    const isStaleQueued =
      existingJob.status === "queued" &&
      Date.now() - existingJob.createdAt.getTime() > 60 * 60 * 1000;

    if (isStale || isStaleQueued) {
      await prisma.dossierJob.update({
        where: { id: existingJob.id },
        data: {
          status: "failed",
          errorMessage: "Auto-failed: stale job replaced by new request",
          completedAt: new Date(),
          currentStep: null,
        },
      });
      // Fall through to create a new job
    } else {
      return NextResponse.json({
        ok: true,
        jobId: existingJob.id,
        existing: true,
      });
    }
  }

  // Also check for a completed job (allow re-running if older than 24h)
  const recentCompleted = await prisma.dossierJob.findFirst({
    where: {
      listingId: listing.id,
      status: { in: ["complete", "partial"] },
      completedAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
    },
    orderBy: { completedAt: "desc" },
  });

  if (recentCompleted) {
    return NextResponse.json({
      ok: true,
      jobId: recentCompleted.id,
      existing: true,
      message: "Recent dossier exists (< 24h old)",
    });
  }

  // Create new dossier job
  const job = await prisma.dossierJob.create({
    data: {
      listingId: listing.id,
      status: "queued",
      requestedBy: session.user.id,
    },
  });

  // Run the pipeline *after* the response is sent via Next.js `after()` —
  // plain fire-and-forget on Vercel gets killed the moment we return. The
  // detail page polls the GET endpoint for live progress updates.
  after(async () => {
    try {
      await runDossierPipeline(job.id);
    } catch (err) {
      console.error(
        `[dossier-address] Pipeline failed for job ${job.id}:`,
        err,
      );
    }
  });

  return NextResponse.json({
    ok: true,
    jobId: job.id,
    listingId: listing.id,
    existing: false,
  });
}
