"use client";
import { useRef, useState } from 'react';
import { parseScenePlan, type ScenePlan } from '@/lib/generate-scene-plan';
import { longformPlanTarget, type LongformQueue } from '@/lib/generate-longform';
import { ControlNote } from './control-note';
export function GuidedScenes({queue,busy,onPlan}:{queue:LongformQueue;busy:boolean;onPlan:(plan:ScenePlan,audio:boolean)=>Promise<void>}) {
 const latest = useRef(queue); latest.current = queue;
 const [brief,setBrief]=useState(''); const [audio,setAudio]=useState(false); const [working,setWorking]=useState(false); const [error,setError]=useState('');
 async function draft(){const snapshot=JSON.stringify(queue);setWorking(true);setError('');try{
  const target=longformPlanTarget(queue);
  const response=await fetch('/api/generate/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({scenePlan:true,mode:'motion2',provider:queue.provider,videoModel:queue.video_model,beatSeconds:queue.beat_seconds,message:brief,targetSeconds:target})});
  const data=await response.json();if(!response.ok)throw new Error(data.error||'Planning failed');
  if (snapshot !== JSON.stringify(latest.current)) throw new Error("The project changed while planning. Draft again using the current settings.");
  await onPlan(parseScenePlan(data.scenePlan,Number(data.targetSeconds)||target),(queue.provider !== 'fal' && queue.video_model !== 'ltx-2.5-distilled') ? false : audio);
 }catch(e){setError(e instanceof Error?e.message:String(e));}finally{setWorking(false);}}
 return <fieldset disabled={busy||working} className="gen-guided-scenes"><legend>Describe your video</legend>
 <textarea aria-label="Video idea" value={brief} onChange={e=>setBrief(e.target.value)} placeholder="Describe the whole sequence. We will propose scenes and timing for review." rows={4}/>
 <ControlNote>Describe the whole video in plain words. This drafts a scene plan only.</ControlNote>
 <label>Audio for proposed scenes <select aria-label="Audio for proposed scenes" disabled={(queue.provider !== 'fal' && queue.video_model !== 'ltx-2.5-distilled')} value={(queue.provider !== 'fal' && queue.video_model !== 'ltx-2.5-distilled') ? 'off' : audio?'on':'off'} onChange={e=>setAudio(e.target.value==='on')}><option value="off">Silent</option><option value="on">Generate audio</option></select></label>
 <ControlNote>Whether the drafted scenes should ask for sound. Some renderers stay silent.</ControlNote>
 <p>Target: {longformPlanTarget(queue)}s{longformPlanTarget(queue) !== queue.target_seconds ? ` (rounded from ${queue.target_seconds}s to fit the scene length)` : ""} · Animate your starting image. Review scene detail and timing before rendering.</p>
 <button type="button" onClick={()=>void draft()} disabled={!brief.trim()||!queue.source_image_url.trim()}> {working?'Drafting…':'Draft scene plan — no video charge'}</button>
 <ControlNote>Writes scene cards for you to review. It does not render video or charge for a clip.</ControlNote>
 {error&&<p role="alert">{error}</p>}<p>Review every prompt and duration below before approving the generation estimate.</p></fieldset>;
}
