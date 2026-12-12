import { NextRequest, NextResponse } from "next/server";

import { requireGenerateLibrary } from "@/lib/generate-library-auth";
import {
  LIBRARY_STITCH_RECIPE,
  LIBRARY_STITCH_SOURCE,
  libraryStitchCard,
  parseLibraryStitchClips,
  type LibraryClipRef,
  type LibraryStitchPhase,
} from "@/lib/generate-library-stitch";
import { concatMp4s } from "@/lib/generate-ffmpeg";
import { generateJobFinishPatch, serializeJob } from "@/lib/generate-job-store";
import { readableToBuffer } from "@/lib/generate-media";
import { generateOutputMediaType } from "@/lib/generate-output-media";
import { fetchStoredJobImage, persistJobMp4s } from "@/lib/generate-output-persist";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const STALE_MS = 10 * 60 * 1000;

function jsonError(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

/**
 * POST /api/generate/library/stitch
 * Join library videos in the tapped order. Hard cuts, each clip's audio kept,
 * scale and pad to the first clip's size. Runs on Vercel ffmpeg (the existing
 * Motion stitch path), then saves a new library video. Not a Spark GPU job.
 */
export async function POST(req: NextRequest) {
  const gate = await requireGenerateLibrary();
  if (!gate.ok) return gate.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError("Invalid JSON", 400);
  }
  const parsed = parseLibraryStitchClips(body);
  if (!parsed.ok) return jsonError(parsed.error, 400);
  const clips = parsed.clips;

  const staleBefore = new Date(Date.now() - STALE_MS);
  await prisma.generateJob.updateMany({
    where: {
      createdBy: gate.createdBy,
      status: "running",
      recipe: LIBRARY_STITCH_RECIPE,
      updatedAt: { lt: staleBefore },
      cardJson: { path: ["source"], equals: LIBRARY_STITCH_SOURCE },
    },
    data: {
      status: "failed",
      error: "Stitch stopped before it finished. Select the clips and try again.",
      completedAt: new Date(),
    },
  });
  const active = await prisma.generateJob.findFirst({
    where: {
      createdBy: gate.createdBy,
      status: "running",
      recipe: LIBRARY_STITCH_RECIPE,
      updatedAt: { gt: staleBefore },
      cardJson: { path: ["source"], equals: LIBRARY_STITCH_SOURCE },
    },
    select: { id: true },
  });
  if (active) return jsonError("A library stitch is already running.", 409);

  const stored: { clip: LibraryClipRef; url: string }[] = [];
  for (const clip of clips) {
    const row = await prisma.generateJob.findUnique({ where: { id: clip.jobId } });
    if (!row || row.status !== "done") return jsonError("Each selected clip must be a finished video.", 400);
    const url = row.outputUrls[clip.index];
    if (!url || generateOutputMediaType(url, row.recipe, clip.index) !== "video") {
      return jsonError("The library stitch only joins videos.", 400);
    }
    stored.push({ clip, url });
  }

  const stitchRow = await prisma.generateJob.create({
    data: {
      status: "running",
      recipe: LIBRARY_STITCH_RECIPE,
      backend: "ffmpeg",
      kind: "library-stitch",
      cardJson: libraryStitchCard(clips, "loading", 0),
      createdBy: gate.createdBy,
      startedAt: new Date(),
    },
  });

  let lastReport = 0;
  let pending: Promise<unknown> = Promise.resolve();
  const report = (phase: LibraryStitchPhase, percent: number) => {
    const now = Date.now();
    if (phase === "joining" && now - lastReport < 1200 && percent < 95) return;
    lastReport = now;
    pending = pending.then(() =>
      prisma.generateJob
        .updateMany({
          where: { id: stitchRow.id, status: "running" },
          data: { cardJson: libraryStitchCard(clips, phase, percent) },
        })
        .catch(() => undefined),
    );
  };

  try {
    const buffers: Buffer[] = [];
    for (const item of stored) {
      const fetched = await fetchStoredJobImage(item.clip.jobId, item.url);
      buffers.push(await readableToBuffer(fetched.body));
    }
    report("joining", 1);
    const out = await concatMp4s(buffers, {
      fitToFirst: true,
      timeoutMs: 240_000,
      onProgress: (ratio) => report("joining", Math.max(1, Math.round(ratio * 94))),
    });
    report("saving", 96);
    await pending;
    const refs = await persistJobMp4s(stitchRow.id, [out]);
    if (!refs.length) throw new Error("Stitch saved an empty video.");
    const done = await prisma.generateJob.update({
      where: { id: stitchRow.id },
      data: {
        status: "done",
        outputUrls: refs,
        error: null,
        cardJson: libraryStitchCard(clips, "done", 100),
        ...(await generateJobFinishPatch(stitchRow.id)),
      },
    });
    return NextResponse.json({ stitch: serializeJob(done) });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await pending.catch(() => undefined);
    await prisma.generateJob.update({
      where: { id: stitchRow.id },
      data: {
        status: "failed",
        error: message.slice(0, 2000),
        cardJson: libraryStitchCard(clips, "joining", 0),
        completedAt: new Date(),
      },
    });
    return jsonError(message.slice(0, 500), 502);
  }
}
