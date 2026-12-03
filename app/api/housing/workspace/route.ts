import { z } from "zod";
import { buyerRequestBody, buyerSameOrigin } from "@/lib/buyer-request";
import { verifiedBuyer, readBuyerWorkspace, writeBuyerWorkspace, deleteBuyerWorkspace } from "@/lib/buyer-workspace-store";
import { workspaceWrite } from "@/lib/buyer-workspace";
import { consumeRateLimit } from "@/lib/rate-limit";
export const dynamic = "force-dynamic";
const reply = (body:unknown,status=200) => Response.json(body,{status,headers:{"Cache-Control":"private, no-store",Vary:"Cookie"}});
async function getWorkspace() {
  const id = await verifiedBuyer();
  return id ? reply(await readBuyerWorkspace(id)) : reply({error:"Sign in with a verified account."},401);
}
async function putWorkspace(request:Request) {
  if (!buyerSameOrigin(request)) return reply({error:"Invalid origin."},403);
  const id = await verifiedBuyer();
  if (!id) return reply({error:"Sign in with a verified account."},401);
  if (!(await consumeRateLimit("buyer-workspace:"+id,30,60)).allowed) return reply({error:"Please wait a minute before saving again."},429);
  const body=await buyerRequestBody(request,8192);
  const parsed=workspaceWrite.safeParse(body);
  if (!parsed.success) return reply({error:"Check sharing consent and comparison inputs."},400);
  const revision=await writeBuyerWorkspace(id,parsed.data.revision,parsed.data.settings);
  return revision ? reply({revision}) : reply({error:"Another tab saved changes. Reload before saving again."},409);
}

async function deleteWorkspace(request:Request) {
  if (!buyerSameOrigin(request)) return reply({error:"Invalid origin."},403);
  const id = await verifiedBuyer();
  if (!id) return reply({error:"Sign in with a verified account."},401);
  if (!(await consumeRateLimit("buyer-workspace:"+id,30,60)).allowed) return reply({error:"Please wait a minute before saving again."},429);
  const body=await buyerRequestBody(request,256);
  const parsed=z.object({revision:z.number().int().positive()}).strict().safeParse(body);
  if (!parsed.success) return reply({error:"Invalid revision."},400);
  return await deleteBuyerWorkspace(id,parsed.data.revision) ? reply({deleted:true}) : reply({error:"Comparison changed. Reload before deleting."},409);
}
const unavailable=()=>reply({error:"The workspace is unavailable. Please retry."},503);
export function GET() { return getWorkspace().catch(unavailable); }
export function PUT(request:Request) { return putWorkspace(request).catch(unavailable); }
export function DELETE(request:Request) { return deleteWorkspace(request).catch(unavailable); }
