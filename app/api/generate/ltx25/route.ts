import { createHash } from "node:crypto";
import { requireGenerateAdmin } from "@/lib/generate-auth";
import { prisma } from "@/lib/prisma";
import { serializeJob } from "@/lib/generate-job-store";
import { isBlockedStudioRequest } from "@/lib/generate-director";
import { LTX25_ADDON_WORKER_ERROR, LTX25_MODEL, LTX25_MODEL_REVISION, ltx25CardSchema, ltx25Validation } from "@/lib/generate-ltx25";
import { ltx25Ready, ltx25Capabilities } from "@/lib/generate-ltx25-ready";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET() {
  const gate = await requireGenerateAdmin();
  if (!gate.ok) return gate.response;
  return Response.json({ ...await ltx25Capabilities(), model: LTX25_MODEL });
}
export async function POST(request: Request) {
  const gate = await requireGenerateAdmin();
  if (!gate.ok) return gate.response;
  let body;
  try { body = await request.json(); } catch { return Response.json({ error: "Invalid JSON" }, { status: 400 }); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return Response.json({ error: "Expected a request object" }, { status: 400 });
  const parsed = ltx25CardSchema.safeParse(body.card);
  if (!parsed.success || !["t2v", "i2v"].includes(body.kind)) {
    return Response.json({ error: parsed.success ? "Invalid LTX settings" : (ltx25Validation(body.card) || "Invalid LTX settings") }, { status: 400 });
  }
  const card = parsed.data;
  const lineup = ltx25Validation(card);
  if (lineup) return Response.json({ error: lineup }, { status: 400 });
  if (body.kind === "i2v" && !card.source_image_url) return Response.json({ error: "A starting image is required" }, { status: 400 });
  if (body.kind === "t2v" && card.source_image_url) return Response.json({ error: "Use Image → Video for an image source" }, { status: 400 });
  const safety = isBlockedStudioRequest(card.prompt);
  if (safety.blocked) return Response.json({ error: safety.reason, refused: true }, { status: 400 });
  if (body.dryRun === true) return Response.json({ dryRun: true, started: false, card, model: LTX25_MODEL });
  if (body.start !== true || typeof body.requestId !== "string" || !/^[a-zA-Z0-9-]{16,64}$/.test(body.requestId)) {
    return Response.json({ error: "Explicit start and request ID required" }, { status: 400 });
  }
  const id = 'ltx' + createHash('sha256').update(gate.createdBy + ':' + body.requestId).digest('hex').slice(0, 32);
  const storedCard = { ...card, model: LTX25_MODEL, model_revision: LTX25_MODEL_REVISION };
  const recipe = body.kind === "i2v" ? "spark-ltx25-i2v" : "spark-ltx25-t2v";
  const existing = await prisma.generateJob.findUnique({ where: { id } });
  if (existing) {
    const same = existing.recipe === recipe && JSON.stringify(ltx25CardSchema.parse(existing.cardJson)) === JSON.stringify(card);
    if (!same) return Response.json({ error: "Request ID already used with different settings" }, { status: 409 });
    return Response.json({ job: serializeJob(existing), started: true });
  }
  if (!await ltx25Ready(card)) return Response.json({ error: "This LTX resolution/duration is not ready on Spark" }, { status: 503 });
  if (card.addons !== "off" && !(await ltx25Capabilities()).addons) return Response.json({ error: LTX25_ADDON_WORKER_ERROR }, { status: 503 });
  let row;
  try {
    row = await prisma.generateJob.create({ data: {
      id, status: "queued", recipe, backend: "spark", createdBy: gate.createdBy, cardJson: storedCard,
    } });
  } catch (error) {
    // Prisma can race its emulated upsert on concurrent HTTP requests.
    if ((error as { code?: string }).code !== "P2002") throw error;
    row = await prisma.generateJob.findUniqueOrThrow({ where: { id } });
  }
  if (row.recipe !== recipe || JSON.stringify(ltx25CardSchema.parse(row.cardJson)) !== JSON.stringify(card)) {
    return Response.json({ error: "Request ID already used with different settings" }, { status: 409 });
  }
  return Response.json({ job: serializeJob(row), started: true });
}
