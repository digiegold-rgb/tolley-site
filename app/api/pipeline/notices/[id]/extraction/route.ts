import { prisma } from "@/lib/prisma";
import { secretEquals } from "@/lib/secret-compare";
import { body,failure,response } from "@/lib/foreclosure/http";
import { executePlugin } from "@/lib/foreclosure/plugins";
import { PipelineError } from "@/lib/foreclosure/policy";
export const runtime="nodejs";
export async function POST(request:Request,{params}:{params:Promise<{id:string}>}){
 try{
  if(!secretEquals(request.headers.get("authorization")?.replace(/^Bearer /,""),process.env.GROK_BOT_PLUGIN_TOKEN))throw new PipelineError("Unauthorized",401);
  const notice=await prisma.foreclosureNotice.findUnique({where:{id:(await params).id},select:{id:true,pipelineId:true}});
  if(!notice)throw new PipelineError("Notice not found",404);
  return response(await executePlugin("A",{pipeline_id:notice.pipelineId,notice_id:notice.id,response:await body(request)}));
 }catch(e){return failure(e);}
}
