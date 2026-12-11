import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { owner, body, failure, response } from "@/lib/foreclosure/http";
import { housingInquiry } from "@/lib/housing-intelligence/outcomes";
export async function POST(request: Request) {
  try {
    const reviewerId = await owner(request);
    const input = z.object({ actionId: z.string().min(1).max(128), qualified: z.boolean() }).strict().parse(await body(request, 2048));
    const action = await prisma.leadAction.findFirst({ where: { id: input.actionId, ...housingInquiry }, select: { id: true } });
    if (!action) return response({ error: "Housing inquiry unavailable" }, 404);
    const data = { reviewerId, qualified: input.qualified, reviewedAt: new Date() };
    await prisma.housingQualification.upsert({ where: { actionId: action.id }, create: { actionId: action.id, ...data }, update: data });
    return response({ saved: true });
  } catch (e) { return failure(e); }
}
