import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { normalizeEmail, normalizeLicense, normalizeName } from "./roster-policy";

export const DIRECTORY_MAX_AGE_MS = 36 * 60 * 60 * 1000;
export type ApplicationIdentity = {legalName:string;agentEmail:string;licenseState:string;licenseNumber:string};
const memberSchema=z.object({id:z.string().min(1),name:z.string().min(1),email:z.string().trim().pipe(z.email()),license:z.string().min(1),officeId:z.string(),brokerage:z.string(),mlsId:z.string(),status:z.string()});
export type DirectoryIdentity = z.infer<typeof memberSchema>;
export function directoryFingerprint(member:DirectoryIdentity,state:string) {
  return createHash("sha256").update(JSON.stringify({id:member.id,name:normalizeName(member.name),email:normalizeEmail(member.email),license:normalizeLicense(member.license),officeId:member.officeId,brokerage:member.brokerage,mlsId:member.mlsId,status:member.status,state})).digest("hex");
}
const roleAddress=/(^|[._+\-])(info|office|admin|team|sales|contact|support|reception|receptionist|assistant|hello|billing|brokerage)([._+\-]|$)/i;
export type DirectoryCandidate = {source:"directory";id:string;batchId:string;fingerprint:string;email:string};
export type DirectoryResult = {available:boolean;reason:string|null;candidate?:DirectoryCandidate};

/** Read only the published private replica. Never calls MLS Grid or exports contacts. */
export async function directoryCandidate(tx:Prisma.TransactionClient,application:ApplicationIdentity,now=new Date()):Promise<DirectoryResult> {
  const [tables]=await tx.$queryRaw<{available:boolean}[]>`SELECT to_regclass('public."MlsDirectorySync"') IS NOT NULL AND to_regclass('public."MlsDirectoryMember"') IS NOT NULL AS available`;
  if(!tables.available)return {available:false,reason:null};
  // Same lock as the directory publisher, shared for readers. Snapshot cannot change mid-check.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock_shared(612120701)`;
  const [sync]=await tx.$queryRaw<{checkedAt:Date|null;publishedAt:Date|null;error:string|null}[]>`SELECT "checkedAt","publishedAt",error FROM "MlsDirectorySync" WHERE id='heartland'`;
  if(!sync)return {available:false,reason:null};
  const fail=(reason:string):DirectoryResult=>({available:true,reason});
  if(sync.error||!sync.checkedAt||!sync.publishedAt)return fail("directory_unavailable");
  const age=now.getTime()-sync.checkedAt.getTime();
  if(age<0||age>DIRECTORY_MAX_AGE_MS)return fail("directory_stale");
  const [controlTable]=await tx.$queryRaw<{available:boolean}[]>`SELECT to_regclass('public."MlsGridControl"') IS NOT NULL AS available`;
  if(!controlTable.available)return fail("mls_control_unavailable");
  const [control]=await tx.$queryRaw<{paused:boolean}[]>`SELECT paused FROM "MlsGridControl" WHERE id='mls-grid' FOR SHARE`;
  if(!control||control.paused)return fail("mls_stopped");
  const rows=await tx.$queryRaw<{payload:unknown}[]>`SELECT payload FROM "MlsDirectoryMember" WHERE upper(trim(payload->>'license'))=${normalizeLicense(application.licenseNumber)} LIMIT 2`;
  if(rows.length!==1)return fail(rows.length?"directory_license_ambiguous":"directory_license_missing");
  const parsed=memberSchema.safeParse(rows[0].payload);
  if(!parsed.success)return fail("directory_incomplete");
  const member=parsed.data;
  if(member.status!=="Active")return fail("membership_not_active");
  if(normalizeName(member.name)!==normalizeName(application.legalName))return fail("name_mismatch");
  const email=normalizeEmail(member.email);
  if(email!==normalizeEmail(application.agentEmail))return fail("email_mismatch");
  if(roleAddress.test(email.split("@")[0]))return fail("email_role_address");
  const [count]=await tx.$queryRaw<{count:number}[]>`SELECT count(*)::int AS count FROM "MlsDirectoryMember" WHERE lower(trim(payload->>'email'))=${email}`;
  if(count.count!==1)return fail("email_not_unique_individual");
  // MemberStateLicense does not include a separate state. Applicant state is checked
  // independently against the state registry; never infer it from digits or brokerage.
  return {available:true,reason:null,candidate:{source:"directory",id:member.id,batchId:"directory",fingerprint:directoryFingerprint(member,application.licenseState),email}};
}

export async function directoryHealth(tx:Prisma.TransactionClient) {
  const [table]=await tx.$queryRaw<{available:boolean}[]>`SELECT to_regclass('public."MlsDirectorySync"') IS NOT NULL AS available`;
  if(!table.available)return null;
  const [sync]=await tx.$queryRaw<{checkedAt:Date|null;publishedAt:Date|null;error:string|null}[]>`SELECT "checkedAt","publishedAt",error FROM "MlsDirectorySync" WHERE id='heartland'`;
  if(!sync)return null;
  const [counts]=await tx.$queryRaw<{members:number;emails:number;licenses:number}[]>`SELECT count(*)::int AS members,count(*) FILTER(WHERE coalesce(payload->>'email','')<>'')::int AS emails,count(*) FILTER(WHERE coalesce(payload->>'license','')<>'')::int AS licenses FROM "MlsDirectoryMember"`;
  const [controlTable]=await tx.$queryRaw<{available:boolean}[]>`SELECT to_regclass('public."MlsGridControl"') IS NOT NULL AS available`;
  const control=controlTable.available?await tx.$queryRaw<{paused:boolean}[]>`SELECT paused FROM "MlsGridControl" WHERE id='mls-grid'`:[];
  return {source:"directory",...sync,...counts,mlsPaused:control[0]?.paused??null,fresh:!!sync.checkedAt&&!sync.error&&Date.now()-sync.checkedAt.getTime()>=0&&Date.now()-sync.checkedAt.getTime()<=DIRECTORY_MAX_AGE_MS};
}
