import {prisma} from '@/lib/prisma';
import {saveInbound} from '@/lib/leads/intelligence-intake';
import {body,response,failure} from '@/lib/leads/service-http';
import {PipelineError} from '@/lib/foreclosure/policy';
import {serviceAuth} from '@/lib/leads/service-auth';
import {intakeSchema,phoneAnchor} from '@/lib/leads/intelligence-policy';
export async function GET(req:Request){try{
 const key=await serviceAuth(req,'leads:read');const q=new URL(req.url).searchParams;
 const phone=phoneAnchor(q.get('phone')||undefined),email=q.get('email')?.trim().toLowerCase();
 if(!phone&&!email)throw new PipelineError('Phone or email required',400);
 // Both supplied anchors must match; do not join unrelated people by either anchor.
 const lead=await prisma.lead.findFirst({where:{ownerSubscriberId:key.subscriberId,...(phone?{ownerPhone:phone}:{}),...(email?{ownerEmail:email}:{})},select:{id:true,ownerName:true,ownerPhone:true,ownerEmail:true,status:true}});
 return response({lead},lead?200:404);
}catch(e){return failure(e);}}
export async function POST(req:Request){try{
 const key=await serviceAuth(req,'leads:write');const v=intakeSchema.parse(await body(req,12000));
 const idem=req.headers.get('idempotency-key');if(!idem||idem.length>150)throw new PipelineError('Idempotency-Key required',400);
 if(Date.parse(v.inquiryAt)>Date.now()+60000)throw new PipelineError('Future inquiry timestamp',400);
 return response(await saveInbound(key.subscriberId,v,idem,key.id));
}catch(e){return failure(e);}}
