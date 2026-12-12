import type { Prisma } from "@prisma/client";
import { directoryCandidate, type ApplicationIdentity } from "./directory-source";
import { normalizeLicense, rosterMismatch } from "./roster-policy";
export type VerificationCandidate={source:"directory"|"roster";id:string;batchId:string;fingerprint:string|null;email:string};
export async function verificationCandidate(tx:Prisma.TransactionClient,application:ApplicationIdentity,batchId:string|null,now=new Date()):Promise<{reason:string|null;candidate?:VerificationCandidate}> {
  const directory=await directoryCandidate(tx,application,now);
  // A configured directory is authoritative. An outage/mismatch must never fall back
  // to a CSV that could contain an older address or revoked membership.
  if(directory.available)return directory;
  const row=batchId?await tx.tagentRosterRecord.findUnique({where:{batchId_licenseState_licenseNumber:{batchId,licenseState:application.licenseState,licenseNumber:normalizeLicense(application.licenseNumber)}}}):null;
  if(!row)return {reason:"roster_match_unavailable"};
  const reason=rosterMismatch(application,row,await tx.tagentRosterRecord.count({where:{batchId:row.batchId,agentEmail:row.agentEmail}}),now);
  return reason?{reason}:{reason:null,candidate:{source:"roster",id:row.id,batchId:row.batchId,fingerprint:null,email:row.agentEmail}};
}
