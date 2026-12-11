import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {prisma} from '../lib/prisma';
import {planLongformQueue} from '../lib/generate-longform';
import {saveLongformQueue} from '../lib/generate-longform-store';
import {stitchLongform} from '../lib/generate-longform-actions';
async function main(){
 if(!process.env.DATABASE_URL?.includes('127.0.0.1:55479/tolley_generate_test'))throw new Error('Isolated guided test database only');
 const dir=await mkdtemp(join(tmpdir(),'generate-export-'));const original=globalThis.fetch;
 try{
  await prisma.generateJob.deleteMany();
  execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=c=blue:s=64x64:r=30','-t','2','-c:v','libx264','-pix_fmt','yuv420p',join(dir,'clip.mp4')]);
  const bytes=await readFile(join(dir,'clip.mp4'));const store=new Map<string,Uint8Array>();
  process.env.GENERATE_SPARK_STORE_URL='https://store.invalid';process.env.GENERATE_SPARK_STORE_KEY='test-only';
  globalThis.fetch=async(input,init)=>{const path=new URL(String(input)).pathname;if(init?.method==='PUT'){store.set(path,new Uint8Array(init.body as Uint8Array));return new Response('{}',{status:200});}const body=store.get(path);return body?new Response(body,{headers:{'content-type':'video/mp4'}}):new Response('missing',{status:404});};
  const q=planLongformQueue({targetSeconds:10,beatSeconds:5,sourceImageUrl:'https://example.com/source.png',script:'One clip.\nAnother clip.'});
  for(let i=0;i<q.beats.length;i++){const id=`export-test-${i}`;store.set(`/generate-jobs/${id}/0`,bytes);await prisma.generateJob.create({data:{id,recipe:'fal-wan-i2v',status:'done',cardJson:{},createdBy:'test',outputUrls:[`spark:generate-jobs/${id}/0.mp4`]}});q.beats[i]={...q.beats[i],status:'approved',job_id:id};}
  const parent=await saveLongformQueue({createdBy:'test',queue:q});
  const a=await (await stitchLongform('test',q,parent.row.id)).json();assert.ok(a.stitch.id);
  const b=await (await stitchLongform('test',q,parent.row.id)).json();assert.equal(b.stitch.id,a.stitch.id);assert.equal(b.reused,true);
  store.delete(`/generate-jobs/${a.stitch.id}/0`);
  const c=await (await stitchLongform('test',q,parent.row.id)).json();assert.notEqual(c.stitch.id,a.stitch.id);
  const reordered={...q,beats:[...q.beats].reverse()};const d=await (await stitchLongform('test',reordered,parent.row.id)).json();assert.notEqual(d.stitch.id,c.stitch.id);
  console.log('PASS: export reuse, missing file recovery, changed order invalidation; synthetic clips only');
 }finally{globalThis.fetch=original;await rm(dir,{recursive:true,force:true});}
}
main().finally(()=>prisma.$disconnect()).catch(e=>{console.error(e);process.exitCode=1});
