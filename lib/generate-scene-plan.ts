import { emptyLongformBeat, type LongformQueue } from './generate-longform';
export type ScenePlan = { scenes: { prompt: string; seconds: number }[] };
export function parseScenePlan(raw: unknown, target: number): ScenePlan {
  if (!Number.isInteger(target) || target < 5 || target > 300) throw new Error('Choose a target from 5 to 300 seconds.');
  if (!raw || typeof raw !== 'object' || !Array.isArray((raw as ScenePlan).scenes)) throw new Error('The planner did not return scene cards. Try drafting again.');
  const scenes = (raw as ScenePlan).scenes;
  if (!scenes.length || scenes.length > 150) throw new Error('The plan must contain 1–150 scenes.');
  for (const scene of scenes) if (!scene || typeof scene.prompt !== 'string' || !scene.prompt.trim() || scene.prompt.length > 4000 || !Number.isInteger(scene.seconds) || scene.seconds < 2 || scene.seconds > 30) throw new Error('Each scene needs a prompt and a whole-second duration from 2 to 30.');
  if (scenes.reduce((sum,s) => sum+s.seconds,0) !== target) throw new Error('Scene durations must add up to the target. Adjust the plan or draft again.');
  return { scenes: scenes.map(s => ({prompt:s.prompt.trim(),seconds:s.seconds})) };
}
export function queueFromScenePlan(queue: LongformQueue, plan: ScenePlan, audio: boolean): LongformQueue {
  return {...queue, script:plan.scenes.map(s=>s.prompt).join('\n'), stitch_job_id:'',stitch_error:'',continuity_error:'', beats:plan.scenes.map((s,i)=>emptyLongformBeat({...s,aspect:queue.aspect,audio,source_image_url:i===0?queue.source_image_url:'',from_prev_last:i>0}))};
}
