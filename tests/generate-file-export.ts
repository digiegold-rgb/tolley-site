import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtemp,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {normalizeExportFiles} from '../lib/generate-file-export';
async function main(){
 const dir=await mkdtemp(join(tmpdir(),'file-export-test-'));
 try {
  const paths=[join(dir,'a.mp4'),join(dir,'b.mp4')];
  execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=c=red:s=128x72:r=81/5:d=5','-c:v','libx264','-pix_fmt','yuv420p',paths[0]]);
  execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=c=blue:s=256x144:r=24:d=5','-f','lavfi','-i','sine=frequency=440:sample_rate=48000:duration=5','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac',paths[1]]);
  const file=await normalizeExportFiles(paths,dir,'16:9');
  const data=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-show_format','-of','json',file],{encoding:'utf8'}));
  assert.ok(Math.abs(Number(data.format.duration)-10)<0.15,data.format.duration);
  assert.equal(data.streams[0].width,256);assert.equal(data.streams[0].height,144);
  assert.ok(data.streams.some((s:{codec_type:string})=>s.codec_type==='audio'));
  execFileSync('ffmpeg',['-v','error','-xerror','-i',file,'-enc_time_base','1:90000','-fps_mode','passthrough','-f','null','-']);
  const longFile=await normalizeExportFiles(Array.from({length:120},(_,i)=>paths[i%2]),dir,'16:9');
  const longProbe=JSON.parse(execFileSync('ffprobe',['-v','error','-show_format','-of','json',longFile],{encoding:'utf8'}));
  assert.ok(Math.abs(Number(longProbe.format.duration)-600)<0.15,`Long export duration ${longProbe.format.duration}`);
  execFileSync('ffmpeg',['-v','error','-xerror','-i',longFile,'-enc_time_base','1:90000','-fps_mode','passthrough','-f','null','-']);
  await normalizeExportFiles(paths,dir,'16:9',true);
  await assert.rejects(stat(paths[0]),/ENOENT/);
  await assert.rejects(stat(paths[1]),/ENOENT/);
  console.log('PASS: 120-scene disk export, mixed sizes/frame rates/audio, accurate duration and full decoding');
 }finally{await rm(dir,{recursive:true,force:true});}
}
main().catch(e=>{console.error(e);process.exitCode=1});
