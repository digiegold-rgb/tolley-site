/** Disk-backed Spark export: never buffer the entire movie in Node memory. */
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdtemp, rm, stat, statfs, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { prisma } from './prisma';
import { fetchStoredJobImage } from './generate-output-persist';
import { sparkStoreConfig, sparkOutputRef } from './generate-output';
import { serializeJob } from './generate-job-store';
import { STITCH_RECIPE, type LongformQueue } from './generate-longform';
const exec = promisify(execFile);
const reserve = 50 * 1024**3;
async function diskReserve(dir:string, additional=0) {
  const disk=await statfs(dir);
  if(disk.bavail*disk.bsize < reserve+additional) throw new Error('Export needs more free disk space while preserving the 50 GiB reserve. Export a shorter project.');
}
export async function normalizeExportFiles(paths:string[], dir:string, aspect:string, consumeSources=false) {
  const probes=await Promise.all(paths.map(async path=>JSON.parse((await exec('ffprobe',['-v','error','-show_streams','-of','json',path])).stdout)));
  const videos=probes.map(p=>p.streams.find((s:{codec_type:string})=>s.codec_type==='video'));
  if(videos.some(v=>!v))throw Error('An approved clip has no video stream');
  const largest=videos.reduce((a,b)=>a.width*a.height>=b.width*b.height?a:b);
  const width=aspect==='9:16'?Math.min(largest.width,largest.height):Math.max(largest.width,largest.height);
  const height=aspect==='9:16'?Math.max(largest.width,largest.height):Math.min(largest.width,largest.height);
  const audio=probes.some(p=>p.streams.some((s:{codec_type:string})=>s.codec_type==='audio'));
  const normalized:string[]=[];
  for(let i=0;i<paths.length;i++) {
    const file=join(dir,`normalized-${i}.mp4`), v=videos[i];
    const duration=Number(v.duration);
    if(!Number.isFinite(duration)||duration<=0)throw Error('An approved clip has no valid duration');
    const hasAudio=probes[i].streams.some((s:{codec_type:string})=>s.codec_type==='audio');
    const sourceSize=(await stat(paths[i])).size;
    await diskReserve(dir,Math.ceil(sourceSize*Math.max(1,width*height/(v.width*v.height))*2)+16*1024**2);
    const args=['-nostdin','-v','error','-y','-i',paths[i]];
    if(audio&&!hasAudio)args.push('-f','lavfi','-i','anullsrc=channel_layout=stereo:sample_rate=48000');
    args.push('-map','0:v:0');
    if(audio)args.push('-map',hasAudio?'0:a:0':'1:a:0','-c:a','aac','-ar','48000','-ac','2');else args.push('-an');
    if(v.width!==width||v.height!==height||v.codec_name!=='h264')args.push('-vf',`scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,setsar=1`,'-c:v','libx264','-preset','fast','-crf','18','-pix_fmt','yuv420p','-threads','4');
    else args.push('-c:v','copy');
    args.push('-t',String(duration),'-video_track_timescale','90000','-movflags','+faststart',file);
    await exec('ffmpeg',args,{timeout:180000,maxBuffer:1024*1024});normalized.push(file);
    if(consumeSources)await unlink(paths[i]);
  }
  const list=join(dir,'concat.txt');await writeFile(list,normalized.map(p=>`file '${p.replace(/'/g,"'\\''")}'`).join('\n'));
  const output=join(dir,'output.mp4');
  const outputBudget=(await Promise.all(normalized.map(p=>stat(p)))).reduce((n,s)=>n+s.size,0)+1024**2;
  await diskReserve(dir,outputBudget);
  await exec('ffmpeg',['-nostdin','-v','error','-y','-f','concat','-safe','0','-i',list,'-c','copy','-movflags','+faststart',output],{timeout:180000,maxBuffer:1024*1024});
  await Promise.all(normalized.map(p=>unlink(p)));
  return output;
}
export async function stitchLongformFiles(createdBy:string, saved:{row:{id:string};queue:LongformQueue}, jobIds:string[]) {
  const cfg=sparkStoreConfig();if(!cfg)throw Error('Private Spark storage is unavailable');
  const dir=await mkdtemp(join(tmpdir(),'tolley-file-export-'));
  let exportId:string|undefined;
  try {
    const paths:string[]=[], hash=createHash('sha256').update('file-export:v1').update(saved.queue.aspect).update(JSON.stringify(jobIds));
    for(let i=0;i<jobIds.length;i++) {
      await diskReserve(dir);
      const row=await prisma.generateJob.findUnique({where:{id:jobIds[i]}});
      if(row?.status!=='done'||!row.outputUrls[0])throw Error('An approved clip is missing');
      const media=await fetchStoredJobImage(row.id,row.outputUrls[0]);
      const path=join(dir,`source-${i}.mp4`);
      const source=Buffer.isBuffer(media.body)?Readable.from([media.body]):Readable.fromWeb(media.body as import('node:stream/web').ReadableStream);
      const hashing=new Transform({transform(chunk,_encoding,callback){diskReserve(dir,chunk.length).then(()=>{hash.update(chunk);callback(null,chunk);},callback);}});
      await pipeline(source,hashing,createWriteStream(path,{mode:0o600}));paths.push(path);
    }
    const key=hash.digest('hex');
    const prior=await prisma.generateJob.findFirst({where:{recipe:STITCH_RECIPE,status:'done',cardJson:{path:['export_key'],equals:key}},orderBy:{createdAt:'desc'}});
    if(prior?.outputUrls[0]) {
      try {const media=await fetchStoredJobImage(prior.id,prior.outputUrls[0]);if(!Buffer.isBuffer(media.body))await media.body.cancel();
        const queue={...saved.queue,stitch_job_id:prior.id,stitch_error:''};await prisma.generateJob.update({where:{id:saved.row.id},data:{cardJson:queue}});
        return Response.json({queue,stitch:serializeJob(prior),reused:true});
      }catch{/* Rebuild a missing stored export from original clips. */}
    }
    const row=await prisma.generateJob.create({data:{recipe:STITCH_RECIPE,kind:'export',backend:'spark',createdBy,status:'running',startedAt:new Date(),cardJson:{queue_id:saved.row.id,beat_job_ids:jobIds,export_key:key,stitch_mode:'file-export'}}});
    exportId=row.id;
    const file=await normalizeExportFiles(paths,dir,saved.queue.aspect,true);
    const outputSize=(await stat(file)).size;
    if(outputSize>8*1024**3)throw Error('This export exceeds the 8 GiB storage limit. Split it into shorter projects.');
    const response=await fetch(`${cfg.baseUrl}/generate-jobs/${row.id}/0`,{method:'PUT',headers:{Authorization:`Bearer ${cfg.key}`,'x-api-key':cfg.key,'Content-Type':'video/mp4','Content-Length':String(outputSize)},body:createReadStream(file),duplex:'half'} as unknown as RequestInit);
    if(!response.ok)throw Error(`Private export upload failed (${response.status})`);
    const done=await prisma.generateJob.update({where:{id:row.id},data:{status:'done',completedAt:new Date(),outputUrls:[sparkOutputRef(row.id,0,'mp4')]}});
    const queue={...saved.queue,stitch_job_id:done.id,stitch_error:''};await prisma.generateJob.update({where:{id:saved.row.id},data:{cardJson:queue}});
    return Response.json({queue,stitch:serializeJob(done),started:false});
  } catch(error) {
    const message=error instanceof Error?error.message:String(error);
    if(exportId)await prisma.generateJob.update({where:{id:exportId},data:{status:'failed',error:message.slice(0,1000),completedAt:new Date()}});
    await prisma.generateJob.update({where:{id:saved.row.id},data:{cardJson:{...saved.queue,stitch_error:message}}});
    return Response.json({error:message},{status:500});
  } finally {await rm(dir,{recursive:true,force:true});}
}
