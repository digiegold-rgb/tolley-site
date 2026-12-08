import {Prisma} from '@prisma/client';
import {digest} from './service-auth';
import {PipelineError} from '@/lib/foreclosure/policy';
export function anchorHashes(phone?:string|null,email?:string|null){return [phone,email?.trim().toLowerCase()].filter((v):v is string=>!!v).map(digest);}
export async function assertNotSuppressed(tx:Prisma.TransactionClient,subscriberId:string,phone?:string|null,email?:string|null){
 const hashes=anchorHashes(phone,email);
 const rows=await tx.$queryRaw<{id:string}[]>`SELECT id FROM "LeadResearchSuppression" WHERE "subscriberId"=${subscriberId} AND "anchorHash"=ANY(${hashes}) LIMIT 1`;
 if(rows.length)throw new PipelineError('Contact research is suppressed',409);
}
