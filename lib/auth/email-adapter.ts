import { PrismaAdapter } from "@auth/prisma-adapter";
import type { PrismaClient } from "@prisma/client";

/** Inbox verification must not promote a password or cookies established before email ownership was proved. */
export function emailVerificationAdapter(db:PrismaClient) {
  const adapter=PrismaAdapter(db);
  const updateUser=adapter.updateUser!;
  adapter.updateUser=async user=>{
    if (!(user.emailVerified instanceof Date)) return updateUser(user);
    const {id,...data}=user;
    return db.$transaction(async tx=>{
      const [existing]=await tx.$queryRaw<{emailVerified:Date|null}[]>`SELECT "emailVerified" FROM "User" WHERE id=${id} FOR UPDATE`;
      const firstVerification=!!existing && !existing.emailVerified;
      if (firstVerification) {
        // A password reset can still establish a new password after proving control of this mailbox.
        await tx.credentialAuth.updateMany({where:{userId:id},data:{passwordHash:"inbox-verification-reset-required"}});
      }
      const updated=await tx.user.update({where:{id},data:{...data,...(firstVerification ? {sessionVersion:{increment:1}} : {})}});
      if (!updated.email) throw new Error("Verified account is missing its email address.");
      return {...updated,email:updated.email};
    });
  };
  return adapter;
}
