import {createHash} from 'node:crypto';
import {z} from 'zod';
import {prisma} from '@/lib/prisma';
import {dossierInput,estimateDossier,type DossierInput,type DossierEstimate} from './estimate';
export class DossierError extends Error {constructor(message:string,public status=400){super(message);}}
export const commandSchema=z.discriminatedUnion('action',[
 z.object({action:z.literal('save'),requestId:z.uuid(),id:z.uuid().nullable(),expectedVersion:z.number().int().min(0),input:dossierInput}).strict(),
 z.object({action:z.literal('event'),requestId:z.uuid(),id:z.uuid(),expectedVersion:z.number().int().positive(),kind:z.enum(['approved','conversation','appointment','listed','sold','declined','other_agent','no_response','withdrawn']),note:z.string().trim().max(1500)}).strict(),
]);
type Command=z.infer<typeof commandSchema>;
type Current={id:string;currentVersion:number;status:string;approvedVersion:number|null;approvedAt:Date|null;updatedAt:Date};
export type SavedDossier=Current&{input:DossierInput;estimate:DossierEstimate;createdAt:Date};
export async function listDossiers(ownerId:string) {
 return prisma.$queryRaw<SavedDossier[]>`SELECT d.*,v.input,v.estimate,v."createdAt" FROM "HousingClientDossier" d JOIN "HousingDossierVersion" v ON v."dossierId"=d.id AND v.version=d."currentVersion" WHERE d."ownerId"=${ownerId} ORDER BY d."updatedAt" DESC LIMIT 75`;
}
export async function dossierHistory(ownerId:string,id:string){
 const owner=await prisma.$queryRaw<{id:string}[]>`SELECT id FROM "HousingClientDossier" WHERE id=${id} AND "ownerId"=${ownerId}`;
 if(!owner.length)throw new DossierError('Dossier unavailable',404);
 const [versions,events]=await Promise.all([
  prisma.$queryRaw<{version:number;input:DossierInput;estimate:DossierEstimate;createdAt:Date}[]>`SELECT version,input,estimate,"createdAt" FROM "HousingDossierVersion" WHERE "dossierId"=${id} ORDER BY version DESC LIMIT 100`,
  prisma.$queryRaw<{kind:string;version:number;note:string;createdAt:Date}[]>`SELECT kind,version,note,"createdAt" FROM "HousingDossierEvent" WHERE "dossierId"=${id} ORDER BY "createdAt" DESC LIMIT 100`,
 ]);return {versions,events};
}
export async function applyDossier(ownerId:string,raw:unknown){
 const v:Command=commandSchema.parse(raw),id=v.id??v.requestId;
 if(v.action==='save'&&v.input.asOf>new Date().toISOString().slice(0,10))throw new DossierError('Analysis date cannot be in the future');
 const estimate=v.action==='save'?estimateDossier(v.input):null;
 const hash=createHash('sha256').update(JSON.stringify(v)).digest('hex');
 return prisma.$transaction(async tx=>{
  if(v.action==='save'&&!v.id){
   if(v.expectedVersion!==0)throw new DossierError('A new dossier starts at version zero');
   await tx.$executeRaw`INSERT INTO "HousingClientDossier" (id,"ownerId") VALUES (${id},${ownerId}) ON CONFLICT DO NOTHING`;
  }
  const rows=await tx.$queryRaw<Current[]>`SELECT * FROM "HousingClientDossier" WHERE id=${id} AND "ownerId"=${ownerId} FOR UPDATE`;
  const current=rows[0];if(!current)throw new DossierError('Dossier unavailable',404);
  if(v.action==='save') {
   const existing=await tx.$queryRaw<{dossierId:string;inputHash:string;version:number}[]>`SELECT "dossierId","inputHash",version FROM "HousingDossierVersion" WHERE id=${v.requestId}`;
   if(existing[0]){if(existing[0].dossierId!==id||existing[0].inputHash!==hash)throw new DossierError('Retry key has different content',409);return {id,version:existing[0].version,replayed:true};}
  }else {
   const existing=await tx.$queryRaw<{dossierId:string;version:number;kind:string;note:string}[]>`SELECT "dossierId",version,kind,note FROM "HousingDossierEvent" WHERE id=${v.requestId}`;
   if(existing[0]){const e=existing[0];if(e.dossierId!==id||e.version!==v.expectedVersion||e.kind!==v.kind||e.note!==v.note)throw new DossierError('Retry key has different content',409);return {id,version:e.version,replayed:true};}
  }
  if(current.currentVersion!==v.expectedVersion)throw new DossierError('Dossier changed. Reload before saving.',409);
  if(current.status!=='active')throw new DossierError('Dossier closed or permission withdrawn. Start a new requested analysis.',409);
  if(v.action==='save') {
   if(v.input.inquiryId) {
    const inquiry=await tx.leadAction.findFirst({where:{id:v.input.inquiryId,OR:[{subsite:'housing',action:'ask_about_my_home'},{subsite:'homes',action:'request_realtor_consult'}]},select:{id:true}});
    if(!inquiry)throw new DossierError('Linked housing inquiry unavailable');
   }
   const version=current.currentVersion+1;
   await tx.$executeRaw`INSERT INTO "HousingDossierVersion" (id,"dossierId",version,"inputHash",input,estimate) VALUES (${v.requestId},${id},${version},${hash},${JSON.stringify(v.input)}::jsonb,${JSON.stringify(estimate)}::jsonb)`;
   await tx.$executeRaw`UPDATE "HousingClientDossier" SET "currentVersion"=${version},"approvedVersion"=NULL,"approvedAt"=NULL,"updatedAt"=now() WHERE id=${id}`;
   return {id,version};
  }
  if(v.kind==='approved') {
   const versions=await tx.$queryRaw<{input:DossierInput}[]>`SELECT input FROM "HousingDossierVersion" WHERE "dossierId"=${id} AND version=${v.expectedVersion}`;
   const input=versions[0]?.input;
   if(!input||Date.now()-Date.parse(input.asOf)>31*86400000||Date.now()-Date.parse(input.valueDate)>31*86400000)throw new DossierError('Refresh the analysis and value evidence before approving its draft.',409);
  }
  await tx.$executeRaw`INSERT INTO "HousingDossierEvent" (id,"dossierId",version,kind,note) VALUES (${v.requestId},${id},${v.expectedVersion},${v.kind},${v.note})`;
  if(v.kind==='approved')await tx.$executeRaw`UPDATE "HousingClientDossier" SET "approvedVersion"=${v.expectedVersion},"approvedAt"=now(),"updatedAt"=now() WHERE id=${id}`;
  else {
   const status=v.kind==='withdrawn'?'withdrawn':['sold','declined','other_agent'].includes(v.kind)?'closed':'active';
   await tx.$executeRaw`UPDATE "HousingClientDossier" SET status=${status},"approvedVersion"=NULL,"approvedAt"=NULL,"updatedAt"=now() WHERE id=${id}`;
  }
  return {id,version:current.currentVersion};
 },{timeout:15000});
}
