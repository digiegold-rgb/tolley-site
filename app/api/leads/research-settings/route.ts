import { NextResponse } from "next/server";
import { ownerToolSession } from "@/lib/leads/owner-tool-auth";
import { prisma } from "@/lib/prisma";
import { METRO_COUNTIES } from "@/lib/leads/territory";
export async function POST(req: Request) {
  const session = await ownerToolSession();
  if (!session || req.headers.get("origin") !== new URL(req.url).origin)
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  const sub = await prisma.leadSubscriber.findUnique({
    where: { userId: session.user!.id! },
  });
  if (!sub || sub.status !== "active")
    return NextResponse.json(
      { error: "Active workspace required" },
      { status: 403 },
    );
  const body = await req.json().catch(() => null);
  if (
    !Array.isArray(body?.counties) ||
    !body.counties.length ||
    body.counties.some(
      (x: unknown) =>
        !METRO_COUNTIES.includes(x as (typeof METRO_COUNTIES)[number]),
    )
  )
    return NextResponse.json(
      { error: "Select supported counties" },
      { status: 400 },
    );
  const counties = [...new Set<string>(body.counties)];
  await prisma.crmActivity.upsert({
    where: { id: `research-settings:${sub.id}` },
    create: {
      id: `research-settings:${sub.id}`,
      subscriberId: sub.id,
      type: "research_settings",
      title: "Research territory",
      metadata: { counties },
    },
    update: { metadata: { counties } },
  });
  return NextResponse.json({ counties });
}
