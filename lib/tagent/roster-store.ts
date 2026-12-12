import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { AccessError } from "./access";
import { parseRosterCsv } from "./roster-csv";
import { normalizeName, ROSTER_MAX_AGE_MS } from "./roster-policy";

export async function lockRoster(tx: Prisma.TransactionClient) {
  await tx.tagentRosterControl.upsert({where:{id:"active"},create:{id:"active"},update:{}});
  const [control] = await tx.$queryRaw<{batchId:string|null}[]>`SELECT "batchId" FROM "TagentRosterControl" WHERE id='active' FOR UPDATE`;
  return control;
}
export function previewRoster(csv:string, now=new Date()) {
  const result=parseRosterCsv(csv,now);
  return {checksum:result.checksum,rows:result.records.length,duplicateEmails:result.duplicateEmails,
    staleRows:result.records.filter(r=>now.getTime()-new Date(r.last_updated).getTime()>ROSTER_MAX_AGE_MS).length,
    activeRows:result.records.filter(r=>r.heartland_status==="active").length,
    nonIndividualRows:result.records.filter(r=>r.email_type!=="individual").length};
}
export async function importRoster(actorId:string,csv:string,source:string,expectedChecksum:string) {
  const parsed=parseRosterCsv(csv);
  if(parsed.checksum!==expectedChecksum)throw new AccessError(409,"CSV changed after preview; preview it again");
  if(!source.trim() || source.length>300)throw new AccessError(400,"Record the roster source");
  return prisma.$transaction(async tx=>{
    await lockRoster(tx);
    const batch=await tx.tagentRosterBatch.create({data:{source:source.trim(),checksum:parsed.checksum,importedBy:actorId}});
    for(let offset=0;offset<parsed.records.length;offset+=500) {
      await tx.tagentRosterRecord.createMany({data:parsed.records.slice(offset,offset+500).map(r=>({batchId:batch.id,legalName:r.legal_name,normalizedName:normalizeName(r.legal_name),agentEmail:r.email,licenseState:r.license_state,licenseNumber:r.license_number,brokerage:r.brokerage,heartlandMemberId:r.heartland_member_id||null,membershipStatus:r.heartland_status,emailType:r.email_type,lastUpdated:new Date(r.last_updated)}))});
    }
    await tx.tagentRosterControl.update({where:{id:"active"},data:{batchId:batch.id}});
    // Every new snapshot requires fresh evidence; old links cannot grant access.
    await tx.tagentEmailChallenge.updateMany({where:{consumedAt:null,source:"roster"},data:{consumedAt:new Date()}});
    const affected=await tx.tagentVerification.findMany({where:{status:"approved",approvalMethod:"automatic",verificationSource:"roster"},select:{userId:true,revision:true}});
    await tx.tagentVerification.updateMany({where:{status:"approved",approvalMethod:"automatic",verificationSource:"roster"},data:{status:"pending",identityConfirmed:false,emailConfirmed:false,licenseConfirmed:false,heartlandConfirmed:false,verifiedAt:null,approvedRosterId:null,notes:"Roster replaced; fresh verification required",revision:{increment:1}}});
    if(affected.length)await tx.tagentAudit.createMany({data:affected.map(r=>({userId:r.userId,actorId,action:"verification.roster_replaced",evidence:{batchId:batch.id,previousRevision:r.revision}}))});
    await tx.tagentAudit.create({data:{userId:actorId,actorId,action:"roster.imported",evidence:{batchId:batch.id,source,checksum:parsed.checksum,rows:parsed.records.length,invalidated:affected.length}}});
    return {batchId:batch.id,rows:parsed.records.length,invalidated:affected.length};
  },{timeout:60000});
}
