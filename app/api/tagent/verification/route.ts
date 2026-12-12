export const maxDuration = 60;
import { beginVerification, hasVerifiedAgentAccess } from "@/lib/tagent/auto-verification";
import { readBody, account, response, AccessError } from "@/lib/tagent/access";
import { prisma } from "@/lib/prisma";
import { verificationInput } from "@/lib/tagent/verification";
import { verifyLicense } from "@/lib/leads/license-verify";
import { consumeRateLimit } from "@/lib/rate-limit";
export async function GET(r: Request) { return response(async () => { const a = await account(r); const row = await prisma.tagentVerification.findUnique({ where: { userId: a.userId } }); return row ? {...row, accessVerified: await hasVerifiedAgentAccess(a.userId)} : null; }); }
export async function POST(r: Request) {
    return response(async () => {
        const a = await account(r);
        const limit = await consumeRateLimit(`tagent-review:${a.userId}`, 5, 3600);
        if (!limit.allowed)
            throw new AccessError(429, "Try again later");
        const parsed = verificationInput.safeParse(await readBody(r));
        if (!parsed.success)
            throw new AccessError(400, "Enter your legal name, agent email, state and license number");
        const data = parsed.data;
        const evidence = await verifyLicense(data.licenseState, data.licenseNumber);
        const application = await prisma.$transaction(async (tx) => {
            const row = await tx.tagentVerification.upsert({ where: { userId: a.userId }, create: { userId: a.userId, ...data, registryEvidence: { ...evidence } }, update: { ...data, registryEvidence: { ...evidence }, status: "pending", approvalMethod:"manual", approvedRosterId:null, directoryMemberId:null, directoryFingerprint:null, verifiedAt:null, identityConfirmed: false, emailConfirmed: false, licenseConfirmed: false, heartlandConfirmed: false, reviewedBy: null, notes: "", revision: { increment: 1 } } });
            await tx.tagentAudit.create({ data: { userId: a.userId, actorId: a.userId, action: "verification.submitted", evidence: { revision: row.revision, ...data } } });
            return row;
        });
        const automation = await beginVerification(a.userId).catch(() => ({status:"manual_review",message:"Application saved for HQ review. You can retry email verification."}));
        return {...application, automation};
    });
}
