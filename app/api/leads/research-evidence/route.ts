import { NextResponse } from "next/server";
import { z } from "zod";
import { ownerToolSession } from "@/lib/leads/owner-tool-auth";
import { prisma } from "@/lib/prisma";
const targetSchema = z.object({
  kind: z.enum(["mls", "dossier"]),
  id: z.string().min(1).max(180),
});
const factSchema = z.object({
  label: z.enum([
    "Owner / representative",
    "Phone",
    "Tax-payment history",
    "Current payoff",
    "Deed",
    "Lien",
    "Other property fact",
  ]),
  value: z.string().trim().min(1).max(1500),
  source: z
    .url()
    .refine((v) => ["https:", "http:"].includes(new URL(v).protocol)),
  observedAt: z.iso.date(),
  effectiveAt: z.iso.date().nullable(),
  confirmed: z.literal(true),
});
async function access(target: z.infer<typeof targetSchema>) {
  const session = await ownerToolSession();
  if (!session) return null;
  const sub = await prisma.leadSubscriber.findUnique({
    where: { userId: session.user!.id! },
  });
  if (!sub || sub.status !== "active") return null;
  const exists =
    target.kind === "mls"
      ? await prisma.crmActivity.findFirst({
          where: { id: target.id, subscriberId: sub.id, type: "mls_capture" },
          select: { id: true },
        })
      : await prisma.dossierJob.findFirst({
          where: {
            id: target.id,
            OR: [{ requestedBy: session.user!.id! }, { requestedBy: null }, {requestedBy:{in:["admin","system","cron"]}}],
          },
          select: { id: true },
        });
  return exists ? sub : null;
}
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const t = targetSchema.safeParse({ kind: q.get("kind"), id: q.get("id") });
  if (!t.success)
    return NextResponse.json({ error: "Invalid target" }, { status: 400 });
  const sub = await access(t.data);
  if (!sub) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const rows = await prisma.crmActivity.findMany({
    where: {
      subscriberId: sub.id,
      type: "property_evidence",
      metadata: { path: ["target"], equals: `${t.data.kind}:${t.data.id}` },
    },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  return NextResponse.json(
    {
      evidence: rows.map((r) => (r.metadata as { evidence: unknown }).evidence),
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
export async function POST(req: Request) {
  if (req.headers.get("origin") !== new URL(req.url).origin)
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const body = await req.json().catch(() => null);
  const t = targetSchema.safeParse(body);
  const f = factSchema.safeParse(body?.evidence);
  if (!t.success || !f.success)
    return NextResponse.json(
      {
        error:
          "A source, observation date and explicit confirmation are required",
      },
      { status: 400 },
    );
  const sub = await access(t.data);
  if (!sub) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (Date.parse(f.data.observedAt) > Date.now())
    return NextResponse.json(
      { error: "Observation cannot be in the future" },
      { status: 400 },
    );
  const evidence = {
    ...f.data,
    id: crypto.randomUUID(),
    status: "verified record",
    verifiedAt: new Date().toISOString(),
  };
  await prisma.crmActivity.create({
    data: {
      subscriberId: sub.id,
      type: "property_evidence",
      title: "Owner verified property evidence",
      metadata: { target: `${t.data.kind}:${t.data.id}`, evidence },
    },
  });
  return NextResponse.json({ evidence });
}
