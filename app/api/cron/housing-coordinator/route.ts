import { timingSafeEqual } from 'node:crypto';
import { runCoordinator } from '@/lib/acquisition/coordinator';
import { observationSchema, reviewSchema } from '@/lib/acquisition/coordinator-policy';
import { prisma } from '@/lib/prisma';
import type { CoordinatorReport } from '@/lib/acquisition/coordinator';
import { body, response, failure } from '@/lib/foreclosure/http';
export const runtime='nodejs';
export const maxDuration=60;
function authorized(req:Request) {
 const expected=Buffer.from(`Bearer ${process.env.CRON_SECRET||''}`),actual=Buffer.from(req.headers.get('authorization')||'');
 return !!process.env.CRON_SECRET && actual.length===expected.length && timingSafeEqual(actual,expected);
}
export async function POST(req:Request) {
 if(!authorized(req))return response({error:'Unauthorized'},401);
 try {
  const result=await runCoordinator(observationSchema.parse(await body(req,8192)));
  return response(result,result.status==='failed'?503:200);
 }catch(e){return failure(e);}
}
export async function PATCH(req:Request) {
 if(!authorized(req))return response({error:'Unauthorized'},401);
 try {
  const v=reviewSchema.parse(await body(req,4096));
  const rows=await prisma.$queryRaw<{report:CoordinatorReport}[]>`SELECT report FROM "HousingCoordinatorRun" WHERE key=${v.key} AND status='completed' AND "startedAt">now()-interval '2 hours'`;
  const report=rows[0]?.report;
  if(!report || v.priorities.some(id=>!report.issues.some(i=>i.id===id)))return response({error:'Unknown run or evidence ID'},400);
  const review={model:v.model,reviewedAt:new Date().toISOString(),priorities:v.priorities};
  await prisma.$executeRaw`UPDATE "HousingCoordinatorRun" SET report=jsonb_set(report,'{aiReview}',${JSON.stringify(review)}::jsonb) WHERE key=${v.key} AND NOT (report ? 'aiReview')`;
  return response({saved:true});
 }catch(e){return failure(e);}
}
