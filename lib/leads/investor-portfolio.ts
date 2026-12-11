import {z} from 'zod';
import {prisma} from '@/lib/prisma';
import {portfolioSchema} from '@/lib/bob/portfolio';
import {PipelineError} from '@/lib/foreclosure/policy';
export const portfolioWrite=z.object({revision:z.number().int().min(0),portfolio:portfolioSchema}).strict();
export async function readPortfolio(subscriberId:string){
 const [r]=await prisma.$queryRaw<{revision:number;data:unknown;updatedAt:Date}[]>`SELECT revision,data,"updatedAt" FROM "InvestorPortfolio" WHERE "subscriberId"=${subscriberId}`;
 return {revision:r?.revision??0,portfolio:r?portfolioSchema.parse(r.data):{version:1 as const,properties:[]},updatedAt:r?.updatedAt??null};
}
export async function savePortfolio(subscriberId:string,value:unknown){
 const v=portfolioWrite.parse(value);
 const rows=await prisma.$queryRaw<{revision:number;updatedAt:Date}[]>`INSERT INTO "InvestorPortfolio"("subscriberId",revision,data)
 SELECT ${subscriberId},1,${JSON.stringify(v.portfolio)}::jsonb WHERE ${v.revision}=0
 ON CONFLICT("subscriberId") DO NOTHING RETURNING revision,"updatedAt"`;
 if(rows.length)return {...rows[0],portfolio:v.portfolio};
 const changed=await prisma.$queryRaw<{revision:number;updatedAt:Date}[]>`UPDATE "InvestorPortfolio" SET data=${JSON.stringify(v.portfolio)}::jsonb,revision=revision+1,"updatedAt"=now() WHERE "subscriberId"=${subscriberId} AND revision=${v.revision} RETURNING revision,"updatedAt"`;
 if(!changed.length)throw new PipelineError('This portfolio changed on another device. Export your unsaved work, then reload before saving.',409);
 return {...changed[0],portfolio:v.portfolio};
}
