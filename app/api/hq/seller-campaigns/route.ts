import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {prisma} from '@/lib/prisma';
import {ownerToolSession} from '@/lib/leads/owner-tool-auth';
import {body,response,failure} from '@/lib/foreclosure/http';
import {PipelineError} from '@/lib/foreclosure/policy';
import {digest} from '@/lib/leads/service-auth';
import {campaignSchema} from '@/lib/leads/intelligence-policy';
import {enrollSeller} from '@/lib/leads/seller-delivery';
const schema=z.discriminatedUnion('action',[
 z.object({action:z.literal('enroll'),id:z.uuid(),inquiryId:z.string().min(1).max(150),expectedVersion:z.number().int().positive()}).strict(),
 z.object({action:z.literal('save'),id:z.uuid().optional(),expectedVersion:z.number().int().nonnegative(),config:campaignSchema}).strict(),
 z.object({action:z.enum(['approve','pause']),id:z.uuid(),expectedVersion:z.number().int().positive()}).strict(),
]);
export async function POST(req:Request){try{
 const session=await ownerToolSession();if(!session?.user?.id)throw new PipelineError('Owner MFA required',401);
 if(req.headers.get('origin')!==new URL(req.url).origin)throw new PipelineError('Invalid origin',403);
 const sub=await prisma.leadSubscriber.findUnique({where:{userId:session.user.id}});if(!sub||sub.status!=='active')throw new PipelineError('Active owner workspace required',403);
 const v=schema.parse(await body(req,15000));
 if(v.action==='enroll')return response(await enrollSeller(sub.id,v.id,v.inquiryId,v.expectedVersion));
 return response(await prisma.$transaction(async tx=>{
 if(v.action==='save'&&!v.id){
 if(v.expectedVersion!==0)throw new PipelineError('Invalid new version',409);
 const id=randomUUID();await tx.$executeRaw`INSERT INTO "SellerCampaign" (id,"subscriberId",config,"configHash") VALUES (${id},${sub.id},${JSON.stringify(v.config)}::jsonb,${digest(JSON.stringify(v.config))})`;return {id,version:1};
 }
 const rows=await tx.$queryRaw<{version:number;configHash:string}[]>`SELECT version,"configHash" FROM "SellerCampaign" WHERE id=${v.id!} AND "subscriberId"=${sub.id} FOR UPDATE`;
 if(!rows[0])throw new PipelineError('Unavailable',404);if(rows[0].version!==v.expectedVersion)throw new PipelineError('Reload changed campaign',409);
 if(v.action==='save')await tx.$executeRaw`UPDATE "SellerCampaign" SET config=${JSON.stringify(v.config)}::jsonb,"configHash"=${digest(JSON.stringify(v.config))},version=version+1,status='draft',"approvedHash"=NULL,"approvedBy"=NULL,"approvedAt"=NULL,"updatedAt"=now() WHERE id=${v.id!}`;
 else if(v.action==='approve')await tx.$executeRaw`UPDATE "SellerCampaign" SET status='approved',"approvedHash"="configHash","approvedBy"=${session.user!.id!},"approvedAt"=now(),"updatedAt"=now() WHERE id=${v.id}`;
 else await tx.$executeRaw`UPDATE "SellerCampaign" SET status='paused',"updatedAt"=now() WHERE id=${v.id}`;
 return {id:v.id,version:rows[0].version+(v.action==='save'?1:0)};
 }));
}catch(e){return failure(e);}}
