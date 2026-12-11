import { emptyLongformBeat, parseScriptLines, planLongformQueue, LONGFORM_TARGET_MAX, LONGFORM_TARGET_MIN, LONGFORM_MAX_SCENES, type LongformQueue } from './generate-longform';
export type ScenePlan = { scenes: { prompt: string; seconds: number }[] };
export function parseScenePlan(raw: unknown, target: number): ScenePlan {
  if (!Number.isInteger(target) || target < 5 || target > LONGFORM_TARGET_MAX) throw new Error(`Choose a target from 5 to ${LONGFORM_TARGET_MAX} seconds.`);
  if (!raw || typeof raw !== 'object' || !Array.isArray((raw as ScenePlan).scenes)) throw new Error('The planner did not return scene cards. Try drafting again.');
  const scenes = (raw as ScenePlan).scenes;
  if (!scenes.length || scenes.length > LONGFORM_MAX_SCENES) throw new Error(`The plan must contain 1–${LONGFORM_MAX_SCENES} scenes.`);
  for (const scene of scenes) if (!scene || typeof scene.prompt !== 'string' || !scene.prompt.trim() || scene.prompt.length > 4000 || !Number.isInteger(scene.seconds) || scene.seconds < 2 || scene.seconds > 30) throw new Error('Each scene needs a prompt and a whole-second duration from 2 to 30.');
  const total = scenes.reduce((sum, s) => sum + s.seconds, 0);
  if (total > target) throw new Error('Scene durations must not exceed the target. Adjust the plan or draft again.');
  return { scenes: scenes.map(s => ({prompt:s.prompt.trim(),seconds:s.seconds})) };
}
export function queueFromScenePlan(queue: LongformQueue, plan: ScenePlan, audio: boolean): LongformQueue {
  const prior = queue.beats[0];
  const total = plan.scenes.reduce((sum, scene) => sum + scene.seconds, 0);
  return {...queue, target_seconds: total, script:plan.scenes.map(s=>s.prompt).join('\n'), stitch_job_id:'',stitch_error:'',continuity_error:'', beats:plan.scenes.map((s,i)=>emptyLongformBeat({...s,ltx_resolution:prior?.ltx_resolution || queue.ltx_resolution,aspect:queue.aspect,audio,ltx_lora_strength:prior?.ltx_lora_strength,ltx_image_strength:prior?.ltx_image_strength,ltx_smooth_motion:prior?.ltx_smooth_motion,source_image_url:i===0?queue.source_image_url:'',from_prev_last:i>0}))};
}

/** Manual lines define the scene count; the target follows the resulting clips. */
export function queueFromManualScenePlan(queue: LongformQueue): LongformQueue {
  const lines = parseScriptLines(queue.script);
  if (!lines.length) throw new Error('Enter at least one scene in Scene plan before building.');
  const seconds = queue.beat_seconds;
  if (queue.provider !== 'fal' && queue.video_model !== 'ltx-2.5-distilled' && seconds !== 5) throw new Error(`${queue.provider === 'spark' ? 'Spark' : 'Modal'} scenes use 5 seconds. Set the default segment length to 5 seconds.`);
  if (lines.length > LONGFORM_MAX_SCENES) throw new Error(`Use up to ${LONGFORM_MAX_SCENES} scenes per project.`);
  const total = lines.length * seconds;
  if (total > LONGFORM_TARGET_MAX) throw new Error(`This plan totals ${total} seconds. Use fewer scenes or shorter segments to stay within ${LONGFORM_TARGET_MAX} seconds.`);
  if (total < LONGFORM_TARGET_MIN) throw new Error(`The plan needs at least ${LONGFORM_TARGET_MIN} seconds. Add a scene or increase the default segment length.`);
  const planned = planLongformQueue({script:queue.script,targetSeconds:total,beatSeconds:seconds,sourceImageUrl:queue.source_image_url,aspect:queue.aspect,endImageUrl:queue.end_image_url,title:queue.title});
  return {...queue,script:planned.script,target_seconds:total,beats:planned.beats.map(b=>({...b,ltx_resolution:queue.ltx_resolution})),stitch_job_id:'',stitch_error:'',continuity_error:''};
}
