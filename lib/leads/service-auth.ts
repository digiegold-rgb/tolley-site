import {createHash,randomUUID} from 'node:crypto';
import {prisma} from '@/lib/prisma';
import {consumeRateLimit} from '@/lib/rate-limit';
import {PipelineError} from '@/lib/foreclosure/policy';
export const digest=(v:string)=>createHash('sha256').update(v).digest('hex');
export async function serviceAuth(req:Request,scope:string,requestsPerMinute=60){
 const token=req.headers.get('authorization')?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];
 if(!token)throw new PipelineError('Unauthorized',401);
 const rows=await prisma.$queryRaw<{id:string;subscriberId:string;scopes:string[]}[]>`
 SELECT k.id,k."subscriberId",k.scopes FROM "LeadServiceKey" k JOIN "LeadSubscriber" s ON s.id=k."subscriberId"
 WHERE k."keyHash"=${digest(token)} AND k."revokedAt" IS NULL AND k."expiresAt">now() AND s.status='active'`;
 const key=rows[0];if(!key)throw new PipelineError('Unauthorized',401);
 await prisma.$executeRaw`INSERT INTO "LeadServiceAudit" (id,"keyId",method,path,scope,allowed) VALUES (${randomUUID()},${key.id},${req.method},${new URL(req.url).pathname.slice(0,300)},${scope},${key.scopes.includes(scope)})`;
 if(!key.scopes.includes(scope))throw new PipelineError('Scope required',403);
 if(!(await consumeRateLimit('lead-service:'+key.id,requestsPerMinute,60)).allowed)throw new PipelineError('Rate limit exceeded',429);
 await prisma.$executeRaw`UPDATE "LeadServiceKey" SET "lastUsedAt"=now() WHERE id=${key.id}`;
 return key;
}
