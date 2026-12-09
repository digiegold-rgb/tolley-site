import assert from 'node:assert/strict';
import { prisma } from '../lib/prisma';
import { tickSparkVideoJobs } from '../lib/generate-spark-video';
import { SPARK_VIDEO_RECIPE, SPARK_VIDEO_HEARTBEAT } from '../lib/generate-video-provider';
import { sparkVideoWorkerHealthy } from '../lib/generate-longform-run-store';

async function main() {
 if (!process.env.DATABASE_URL?.includes('tolley_generate_test')) throw new Error('Isolated test database required');
 const prefix=`spark-test-${Date.now()}`;let submits=0;let collected=false;let failStore=false;let ambiguous=false;
 const make=async (suffix:string)=>prisma.generateJob.create({data:{id:`${prefix}-${suffix}`,createdBy:'test',backend:'spark',recipe:SPARK_VIDEO_RECIPE,status:'queued',cardJson:{}}});
 const deps: Parameters<typeof tickSparkVideoJobs>[0]={healthy:async()=>true,busy:async()=>false,
  submit:async()=>{submits++;if(ambiguous)throw new Error('response lost after submit');return 'local-receipt';},
  collect:async row=>{if(!row.modalCallId)return {failed:true,error:'missing receipt'};if(failStore)throw new Error('storage offline');return collected?{done:true,stored:`spark:generate-jobs/${row.id}/0.mp4`}:{pending:true};},sync:async()=>{}};
 try{
  const a=await make('first');const b=await make('second');
  await tickSparkVideoJobs(deps);assert.equal(submits,1);assert.equal(await sparkVideoWorkerHealthy(),true);
  await tickSparkVideoJobs(deps);assert.equal(submits,1,'pending local job prevents another GPU submission');
  failStore=true;await assert.rejects(tickSparkVideoJobs(deps),/storage offline/);assert.equal(submits,1);
  assert.equal((await prisma.generateJob.findUniqueOrThrow({where:{id:a.id}})).status,'running');
  failStore=false;collected=true;await tickSparkVideoJobs(deps);assert.equal(submits,2);
  assert.equal((await prisma.generateJob.findUniqueOrThrow({where:{id:a.id}})).status,'done');
  await tickSparkVideoJobs(deps);assert.equal((await prisma.generateJob.findUniqueOrThrow({where:{id:b.id}})).status,'done');
  ambiguous=true;const c=await make('ambiguous');await tickSparkVideoJobs(deps);await tickSparkVideoJobs(deps);
  assert.equal(submits,3,'ambiguous submission never retries automatically');assert.equal((await prisma.generateJob.findUniqueOrThrow({where:{id:c.id}})).status,'failed');
  const d=await make('crash');await prisma.generateJob.update({where:{id:d.id},data:{status:'running'}});await tickSparkVideoJobs(deps);
  assert.equal(submits,3,'crash without receipt never resubmits');assert.equal((await prisma.generateJob.findUniqueOrThrow({where:{id:d.id}})).status,'failed');
  await tickSparkVideoJobs({...deps,healthy:async()=>false});assert.equal(await sparkVideoWorkerHealthy(),false);
  console.log('PASS: Spark single-job queue, receipt retention, storage retry without regeneration, ambiguous/crashed submission hold, readiness heartbeat. No GPU or cloud requests.');
 }finally{await prisma.generateJob.deleteMany({where:{OR:[{id:{startsWith:prefix}},{id:SPARK_VIDEO_HEARTBEAT}]}});}
}
main().finally(()=>prisma.$disconnect()).catch(e=>{console.error(e);process.exitCode=1;});
