import { NextRequest, NextResponse } from "next/server";

import { requireGenerateAdmin } from "@/lib/generate-auth";
import { isGenerateLibraryUnlocked } from "@/lib/generate-library-auth";
import {
  PROJECT_RECIPE_LIST,
  likeContains,
  runGalleryOutputDelete,
  type GalleryDeleteDb,
  type ReferencingRow,
} from "@/lib/generate-output-delete";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Ctx = { params: Promise<{ id: string; index: string }> };

const db: GalleryDeleteDb = {
  findJob: (id) =>
    prisma.generateJob.findUnique({
      where: { id },
      select: { id: true, status: true, recipe: true, outputUrls: true },
    }),
  // Saved projects (Motion 2 / longform / Cinema queues + runs) that mention
  // this job id anywhere in their card, or unfinished jobs still using it as a
  // source. Finished clips that once used this still keep working.
  findBlockingReferences: (id) => prisma.$queryRaw<ReferencingRow[]>`
    SELECT "id", "recipe", "cardJson" FROM "GenerateJob"
    WHERE "id" <> ${id}
      AND "cardJson"::text LIKE ${likeContains(id)}
      AND ("recipe" = ANY(${PROJECT_RECIPE_LIST}) OR "status" NOT IN ('done', 'failed'))
    ORDER BY "createdAt" DESC LIMIT 6`,
  deleteJob: async (id) => {
    await prisma.generateJob.deleteMany({ where: { id } });
  },
  replaceOutputs: async (id, expected, next) =>
    (await prisma.generateJob.updateMany({
      where: { id, outputUrls: { equals: expected } },
      data: { outputUrls: next },
    })).count,
};

/**
 * DELETE /api/generate/jobs/:id/outputs/:index?total=N
 *
 * Deletes ONE library gallery item (one output of one job) and erases its
 * stored file (Spark or Vercel Blob). Last output (or a clip's main video)
 * removes the job record too. Requires generate admin AND the library unlock
 * cookie. Refuses (409) when a saved project references the job. `total` is
 * the output count the browser saw; a mismatch is a 409 so a stale tab can't
 * delete the wrong slot. Already deleted -> 404. Separate from
 * DELETE /api/generate/library, which only re-locks the library.
 */
export async function DELETE(req: NextRequest, ctx: Ctx) {
  const admin = await requireGenerateAdmin();
  if (!admin.ok) return admin.response;
  if (!(await isGenerateLibraryUnlocked(admin.createdBy))) {
    return NextResponse.json({ error: "LIBRARY_LOCKED" }, { status: 403 });
  }
  const { id, index } = await ctx.params;
  const result = await runGalleryOutputDelete(
    { id, rawIndex: index, total: req.nextUrl.searchParams.get("total") },
    { db },
  );
  return NextResponse.json(result.body, { status: result.status });
}
