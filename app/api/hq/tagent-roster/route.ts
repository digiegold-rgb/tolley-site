import { directoryHealth } from "@/lib/tagent/directory-source";
import { z } from "zod";
import { account,response,readBody,AccessError } from "@/lib/tagent/access";
import { prisma } from "@/lib/prisma";
import { previewRoster,importRoster } from "@/lib/tagent/roster-store";
export const maxDuration=60;
export async function GET(r:Request){return response(async()=>{
  const a=await account(r);if(!a.owner)throw new AccessError(403,"Owner only");
  const directory=await prisma.$transaction(tx=>directoryHealth(tx));
  const control=await prisma.tagentRosterControl.findUnique({where:{id:"active"}});
  if(!control?.batchId)return {batch:null,directory};
  return {directory,batch:await prisma.tagentRosterBatch.findUnique({where:{id:control.batchId},include:{_count:{select:{records:true}}}})};
});}
export async function POST(r:Request){return response(async()=>{
  const a=await account(r);if(!a.owner)throw new AccessError(403,"Owner only");
  const body=z.object({csv:z.string(),source:z.string().trim().min(1).max(300),mode:z.enum(["preview","import"]),checksum:z.string().optional(),trusted:z.boolean().optional()}).strict().safeParse(await readBody(r,10_000_000));
  if(!body.success)throw new AccessError(400,"Provide CSV, its source and preview/import mode");
  if(body.data.mode==="preview")return previewRoster(body.data.csv);
  if(!body.data.trusted||!body.data.checksum)throw new AccessError(400,"Preview the CSV and confirm this is a trusted complete roster snapshot");
  return importRoster(a.userId,body.data.csv,body.data.source,body.data.checksum);
});}
