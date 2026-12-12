import { createHash, randomBytes } from "node:crypto";
import type { Prisma, TagentVerification } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { consumeRateLimit } from "@/lib/rate-limit";
import { verifyLicense } from "@/lib/leads/license-verify";
import { AccessError } from "./access";
import { lockRoster } from "./roster-store";
import { normalizeLicense, registryMismatch, ROSTER_MAX_AGE_MS } from "./roster-policy";
import { verificationCandidate, type VerificationCandidate } from "./verification-source";
import { sendVerificationEmail } from "./verification-email";

const hash=(value:string)=>createHash("sha256").update(value).digest("hex");
const manualMessage="Your application is in HQ for review. Automatic verification could not be completed.";
async function currentApproval(tx:Prisma.TransactionClient,a:TagentVerification,batchId:string|null,now=new Date()) {
  if(a.status!=="approved")return false;
  if(a.approvalMethod!=="automatic") {
    const [table]=await tx.$queryRaw<{available:boolean}[]>`SELECT to_regclass('public."MlsGridControl"') IS NOT NULL AS available`;
    if(!table.available)return true;
    const [control]=await tx.$queryRaw<{paused:boolean}[]>`SELECT paused FROM "MlsGridControl" WHERE id='mls-grid'`;
    return !!control&&!control.paused;
  }
  if(!a.verifiedAt||now.getTime()-a.verifiedAt.getTime()>ROSTER_MAX_AGE_MS)return false;
  const result=await verificationCandidate(tx,a,batchId,now);
  const c=result.candidate;
  return !!c&&!result.reason&&(a.verificationSource==="directory"
    ? c.source==="directory"&&c.id===a.directoryMemberId&&c.fingerprint===a.directoryFingerprint
    : c.source==="roster"&&c.batchId===a.approvedRosterId);
}
export async function beginVerification(userId:string) {
  const rate=await consumeRateLimit(`tagent-verify-mail:${userId}`,3,3600);
  if(!rate.allowed)throw new AccessError(429,"Please wait before requesting another verification email");
  const token=randomBytes(32).toString("hex");
  const prepared=await prisma.$transaction(async tx=>{
    const control=await lockRoster(tx);
    let application=await tx.tagentVerification.findUnique({where:{userId}});
    if(!application)throw new AccessError(404,"Submit your agent details first");
    if(application.status==="approved") {
      if(await currentApproval(tx,application,control.batchId))return {status:"approved" as const};
      const changed=await tx.tagentVerification.updateMany({where:{userId,revision:application.revision,status:"approved"},data:{status:"pending",verifiedAt:null,approvedRosterId:null,emailConfirmed:false,identityConfirmed:false,licenseConfirmed:false,heartlandConfirmed:false,revision:{increment:1}}});
      if(!changed.count)throw new AccessError(409,"Application changed; retry");
      application=await tx.tagentVerification.findUniqueOrThrow({where:{userId}});
    }
    const result=application.autoApprovalBlocked?{reason:"owner_review_required",candidate:undefined}:await verificationCandidate(tx,application,control.batchId);
    const candidate=result.candidate;
    if(result.reason||!candidate){
      await tx.tagentVerification.updateMany({where:{userId,revision:application.revision,status:"pending"},data:{notes:result.reason??"roster_match_unavailable"}});
      return {status:"manual_review" as const};
    }
    const recipientRate=await consumeRateLimit(`tagent-verify-recipient:${hash(candidate.email)}`,3,3600);
    if(!recipientRate.allowed)return {status:"manual_review" as const};
    await tx.tagentEmailChallenge.updateMany({where:{userId,consumedAt:null},data:{consumedAt:new Date()}});
    const challenge=await tx.tagentEmailChallenge.create({data:{userId,revision:application.revision,rosterRecordId:candidate.id,batchId:candidate.batchId,source:candidate.source,fingerprint:candidate.fingerprint,tokenHash:hash(token),expiresAt:new Date(Date.now()+30*60*1000)}});
    await tx.tagentVerification.updateMany({where:{userId,revision:application.revision,status:"pending"},data:{notes:"Email confirmation requested"}});
    return {status:"prepared" as const,challengeId:challenge.id,email:candidate.email,revision:application.revision};
  });
  if(prepared.status!=="prepared")return {status:prepared.status,message:prepared.status==="approved"?"Already verified":manualMessage};
  try {
    await sendVerificationEmail(prepared.email,token);
    await prisma.tagentEmailChallenge.update({where:{id:prepared.challengeId},data:{deliveredAt:new Date()}});
    return {status:"email_sent",message:"Check the agent email you submitted. The verification link expires in 30 minutes."};
  }catch{
    await prisma.$transaction(async tx=>{
      await tx.tagentEmailChallenge.update({where:{id:prepared.challengeId},data:{consumedAt:new Date()}});
      await tx.tagentVerification.updateMany({where:{userId,revision:prepared.revision,status:"pending"},data:{notes:"Email delivery failed; retry or review in HQ"}});
    });
    return {status:"manual_review",message:"Email delivery could not be completed. Your application remains in HQ; you can retry later."};
  }
}

async function claimReason(tx:Prisma.TransactionClient,a:TagentVerification,c?:VerificationCandidate) {
  const licenseNumber=normalizeLicense(a.licenseNumber);
  const claimed=await tx.tagentLicenseClaim.findUnique({where:{licenseState_licenseNumber:{licenseState:a.licenseState,licenseNumber}}});
  const existing=await tx.$queryRaw<{userId:string}[]>`SELECT "userId" FROM "TagentVerification" WHERE "licenseState"=${a.licenseState} AND upper(trim("licenseNumber"))=${licenseNumber} AND status='approved' AND "userId"<>${a.userId} LIMIT 1`;
  if((claimed&&claimed.userId!==a.userId)||existing.length)return "license_already_claimed";
  if(c?.source==="directory"){
    const directoryClaim=await tx.tagentDirectoryClaim.findUnique({where:{memberId:c.id}});
    if(directoryClaim&&directoryClaim.userId!==a.userId)return "member_already_claimed";
  }
  return null;
}
export async function confirmVerification(userId:string,token:unknown) {
  if(typeof token!=="string"||!/^[a-f0-9]{64}$/.test(token))throw new AccessError(400,"Invalid verification link");
  const limit=await consumeRateLimit(`tagent-verify-confirm:${userId}`,10,3600);
  if(!limit.allowed)throw new AccessError(429,"Too many verification attempts");
  const challenge=await prisma.tagentEmailChallenge.findUnique({where:{tokenHash:hash(token)}});
  if(!challenge||challenge.userId!==userId||challenge.consumedAt||!challenge.deliveredAt||challenge.expiresAt<=new Date())throw new AccessError(400,"Link expired or already used; request a new one");
  const application=await prisma.tagentVerification.findUnique({where:{userId}});
  if(!application||application.revision!==challenge.revision||application.status!=="pending"||application.autoApprovalBlocked)throw new AccessError(409,"Application changed or requires owner review");
  const evidence=await verifyLicense(application.licenseState as "MO"|"KS",application.licenseNumber);
  return prisma.$transaction(async tx=>{
    const control=await lockRoster(tx);
    const current=await tx.tagentVerification.findUnique({where:{userId}});
    if(!current||current.revision!==challenge.revision||current.status!=="pending"||current.autoApprovalBlocked)throw new AccessError(409,"Application changed; request a new verification");
    const consumed=await tx.tagentEmailChallenge.updateMany({where:{id:challenge.id,userId,consumedAt:null,deliveredAt:{not:null},expiresAt:{gt:new Date()}},data:{consumedAt:new Date()}});
    if(!consumed.count)throw new AccessError(400,"Link expired or already used");
    const result=await verificationCandidate(tx,current,control.batchId);
    const c=result.candidate;
    let reason=result.reason;
    if(!reason&&(!c||c.source!==challenge.source||c.id!==challenge.rosterRecordId||c.batchId!==challenge.batchId||c.fingerprint!==challenge.fingerprint))reason="verification_source_changed";
    if(!reason)reason=registryMismatch(evidence,current.legalName);
    if(!reason)reason=await claimReason(tx,current,c);
    const approved=!reason&&!!c;
    const changed=await tx.tagentVerification.updateMany({where:{userId,revision:challenge.revision,status:"pending",autoApprovalBlocked:false},data:{status:approved?"approved":"pending",emailConfirmed:true,identityConfirmed:approved,licenseConfirmed:approved,heartlandConfirmed:approved,approvalMethod:approved?"automatic":"manual",verificationSource:c?.source??challenge.source,approvedRosterId:approved&&c?.source==="roster"?c.batchId:null,directoryMemberId:approved&&c?.source==="directory"?c.id:null,directoryFingerprint:approved&&c?.source==="directory"?c.fingerprint:null,verifiedAt:approved?new Date():null,registryEvidence:{...evidence,checkedAt:new Date().toISOString()},reviewedBy:approved?"system:agent-verification":null,notes:reason??"Membership record, mailbox and active state license matched",revision:{increment:1}}});
    if(!changed.count)throw new AccessError(409,"Application changed during verification");
    if(approved&&c){
      await tx.tagentLicenseClaim.upsert({where:{licenseState_licenseNumber:{licenseState:current.licenseState,licenseNumber:normalizeLicense(current.licenseNumber)}},create:{licenseState:current.licenseState,licenseNumber:normalizeLicense(current.licenseNumber),userId},update:{}});
      if(c.source==="directory")await tx.tagentDirectoryClaim.upsert({where:{memberId:c.id},create:{memberId:c.id,userId},update:{}});
    }
    await tx.tagentAudit.create({data:{userId,actorId:userId,action:approved?"verification.auto_approved":"verification.manual_required",evidence:{revision:challenge.revision,source:challenge.source,sourceId:challenge.rosterRecordId,reason,registry:{...evidence}}}});
    return {status:approved?"approved":"pending",message:approved?"Your agent identity, email, license and Heartland membership are verified.":manualMessage};
  });
}

/** Live eligibility: current membership, owner Stop, identity and state-check age. */
export async function hasVerifiedAgentAccess(userId:string,now=new Date()) {
  return prisma.$transaction(async tx=>{
    const a=await tx.tagentVerification.findUnique({where:{userId}});
    if(!a)return false;
    const control=await tx.tagentRosterControl.findUnique({where:{id:"active"}});
    return currentApproval(tx,a,control?.batchId??null,now);
  });
}
