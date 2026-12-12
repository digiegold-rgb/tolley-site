import { readBody, account, response, AccessError } from "@/lib/tagent/access";
import { prisma } from "@/lib/prisma";
import { reviewInput } from "@/lib/tagent/verification";
import { lockRoster } from "@/lib/tagent/roster-store";
import { normalizeLicense } from "@/lib/tagent/roster-policy";
export async function GET(r: Request) { return response(async () => {
  const a = await account(r); if (!a.owner) throw new AccessError(403, "Owner only");
  return prisma.tagentVerification.findMany({ orderBy: { updatedAt: "desc" }, take: 200 });
}); }
export async function PATCH(r: Request) { return response(async () => {
  const a = await account(r); if (!a.owner) throw new AccessError(403, "Owner only");
  const p = reviewInput.safeParse(await readBody(r));
  if (!p.success) throw new AccessError(400, "Confirm all four checks and record review notes");
  const { userId, revision, ...data } = p.data;
  return prisma.$transaction(async tx => {
    await lockRoster(tx);
    const row=await tx.tagentVerification.findUnique({where:{userId}});
    if(!row||row.revision!==revision)throw new AccessError(409,"Application changed; reload before reviewing");
    const identity={licenseState:row.licenseState,licenseNumber:normalizeLicense(row.licenseNumber)};
    if(data.status==="approved"){
      const claim=await tx.tagentLicenseClaim.findUnique({where:{licenseState_licenseNumber:identity}});
      const existingApprovals=await tx.$queryRaw<{userId:string}[]>`SELECT "userId" FROM "TagentVerification" WHERE "licenseState"=${identity.licenseState} AND upper(trim("licenseNumber"))=${identity.licenseNumber} AND status='approved' AND "userId"<>${userId} LIMIT 1`;
      if((claim && claim.userId!==userId)||existingApprovals.length)throw new AccessError(409,"License belongs to another account; resolve account ownership before approving");
      await tx.tagentLicenseClaim.upsert({where:{licenseState_licenseNumber:identity},create:{...identity,userId},update:{}});
    }
    const changed = await tx.tagentVerification.updateMany({ where: { userId, revision }, data: {
      ...data, reviewedBy: a.userId, revision: { increment: 1 }, approvalMethod:"manual",approvedRosterId:null,
      verifiedAt:data.status==="approved"?new Date():null, autoApprovalBlocked:data.status!=="approved",
    } });
    if (!changed.count) throw new AccessError(409, "Application changed; reload before reviewing");
    await tx.tagentEmailChallenge.updateMany({where:{userId,consumedAt:null},data:{consumedAt:new Date()}});
    await tx.tagentAudit.create({ data: { userId, actorId: a.userId, action: `verification.${data.status}`, evidence: { revision, ...data } } });
    return { ok: true };
  });
}); }
