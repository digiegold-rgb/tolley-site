import {randomBytes,randomUUID} from 'node:crypto';
import {z} from 'zod';
import {prisma} from '@/lib/prisma';
import {ownerToolSession} from '@/lib/leads/owner-tool-auth';
import {body,response,failure} from '@/lib/foreclosure/http';
import {PipelineError} from '@/lib/foreclosure/policy';
import {digest} from '@/lib/leads/service-auth';
const schema=z.discriminatedUnion('action',[
 z.object({action:z.literal('create'),label:z.string().trim().min(1).max(100),scopes:z.array(z.enum(['leads:read','leads:write','enrich:write','brief:read','research:write'])).min(1),days:z.number().int().min(1).max(90)}).strict(),
 z.object({action:z.literal('revoke'),id:z.uuid()}).strict(),
]);
export async function POST(req:Request){try{
 const session=await ownerToolSession();if(!session?.user?.id)throw new PipelineError('Owner MFA required',401);
 if(req.headers.get('origin')!==new URL(req.url).origin)throw new PipelineError('Invalid origin',403);
 const sub=await prisma.leadSubscriber.findUnique({where:{userId:session.user.id}});if(!sub||sub.status!=='active')throw new PipelineError('Active owner workspace required',403);
 const v=schema.parse(await body(req,3000));
 if(v.action==='revoke'){await prisma.$executeRaw`UPDATE "LeadServiceKey" SET "revokedAt"=now() WHERE id=${v.id} AND "subscriberId"=${sub.id}`;return response({revoked:true});}
 const token=randomBytes(32).toString('base64url'),id=randomUUID(),expiry=new Date(Date.now()+v.days*86400000);
 await prisma.$executeRaw`INSERT INTO "LeadServiceKey" (id,"subscriberId",label,"keyHash",scopes,"expiresAt") VALUES (${id},${sub.id},${v.label},${digest(token)},${v.scopes},${expiry})`;
 return response({id,token,expiresAt:expiry});
}catch(e){return failure(e);}}
