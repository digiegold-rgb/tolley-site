import { z } from "zod";
import { owner,body,failure,response } from "@/lib/foreclosure/http";
import { PipelineError } from "@/lib/foreclosure/policy";
import { deliverApprovedSms } from "@/lib/foreclosure/delivery";
import { sendSms } from "@/lib/twilio";
export const runtime="nodejs";
export async function POST(request:Request) {
 try {
   const actor=await owner(request);
   if(process.env.FORECLOSURE_LIVE_SMS!=="1") throw new PipelineError("Live SMS is disabled; approvals and drafts remain available");
   const {touchId}=z.object({touchId:z.string().min(1).max(200)}).strict().parse(await body(request));
   return response(await deliverApprovedSms(touchId,actor,(to,text,pipelineClaimToken)=>sendSms(to,text,{pipelineClaimToken})));
 }catch(e){return failure(e);}
}
