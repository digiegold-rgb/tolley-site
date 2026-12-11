import {prisma} from '@/lib/prisma';
import {ownerToolSession} from '@/lib/leads/owner-tool-auth';
import {body,response,failure} from '@/lib/foreclosure/http';
import {PipelineError} from '@/lib/foreclosure/policy';
import {intakeSchema} from '@/lib/leads/intelligence-policy';
import {saveInbound} from '@/lib/leads/intelligence-intake';
import {controlIntelligence,controlSchema} from '@/lib/leads/intelligence-controls';
export async function POST(req:Request){try{
 const session=await ownerToolSession();if(!session?.user?.id)throw new PipelineError('Owner MFA required',401);
 if(req.headers.get('origin')!==new URL(req.url).origin)throw new PipelineError('Invalid origin',403);
 const sub=await prisma.leadSubscriber.findUnique({where:{userId:session.user.id}});if(!sub||sub.status!=='active')throw new PipelineError('Active owner workspace required',403);
 const input=await body(req,14000);
 if(input.action==='intake'){
 const v=intakeSchema.parse(input.intake);const idem=req.headers.get('idempotency-key');
 if(!idem||idem.length>150)throw new PipelineError('Idempotency-Key required',400);
 if(Date.parse(v.inquiryAt)>Date.now()+60000)throw new PipelineError('Future inquiry timestamp',400);
 return response(await saveInbound(sub.id,v,idem));
 }
 return response(await controlIntelligence(sub.id,session.user.id,controlSchema.parse(input)));
 }catch(e){return failure(e);}}
