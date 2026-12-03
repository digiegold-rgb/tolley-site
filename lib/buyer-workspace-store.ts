import "server-only";
import { eligiblePropertyUser } from "@/lib/property-oauth";
import { auth } from "@/auth";
import { readMfaIdentity } from "@/lib/auth/mfa-session";
import { prisma } from "@/lib/prisma";
import { workspaceSettings, type BuyerSettings } from "./buyer-workspace";

export async function verifiedBuyer() {
  const session = await auth();
  if (!session?.user?.id || session.impersonatedBy || session.mfaRequired) return null;
  const identity = await readMfaIdentity();
  if (!identity || identity.userId !== (session.workspace?.rootUserId ?? session.user.id)
    || !identity.email || identity.email.toLowerCase() !== session.user.email?.toLowerCase()) return null;
  return await eligiblePropertyUser({id:identity.userId,email:identity.email}) ? identity.userId : null;
}
export async function readBuyerWorkspace(userId: string) {
  const [row] = await prisma.$queryRaw<{settings: unknown;revision:number}[]>`SELECT settings, revision FROM "BuyerWorkspace" WHERE "userId" = ${userId}`;
  return row ? {settings: workspaceSettings.parse(row.settings), revision:row.revision} : {settings:{homes:[],destinations:[]},revision:0};
}
export async function writeBuyerWorkspace(userId:string, revision:number, settings:BuyerSettings) {
  const data = JSON.stringify(settings);
  // Compare-and-swap keeps a stale tab from replacing another tab's work.
  const rows = revision === 0
    ? await prisma.$queryRaw<{revision:number}[]>`INSERT INTO "BuyerWorkspace" ("userId", settings, "acceptedAt") VALUES (${userId}, ${data}::jsonb, NOW()) ON CONFLICT DO NOTHING RETURNING revision`
    : await prisma.$queryRaw<{revision:number}[]>`UPDATE "BuyerWorkspace" SET settings=${data}::jsonb, revision=DEFAULT, "updatedAt"=NOW() WHERE "userId"=${userId} AND revision=${revision} RETURNING revision`;
  return rows[0]?.revision;
}

export async function deleteBuyerWorkspace(userId:string,revision:number) {
  return (await prisma.$executeRaw`DELETE FROM "BuyerWorkspace" WHERE "userId"=${userId} AND revision=${revision}`)===1;
}
