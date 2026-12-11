import assert from 'node:assert/strict';
import {test} from 'node:test';
import {parseScenePlan,queueFromScenePlan,queueFromManualScenePlan} from './generate-scene-plan';
import {planLongformQueue,reconcileSceneEdits,estimateLongformQueue} from './generate-longform';
test('mixed durations and connected prose are preserved, with explicit audio',()=>{
 const plan=parseScenePlan({scenes:[{prompt:'She smiles. Then waves.',seconds:3},{prompt:'She turns slowly.',seconds:7}]},10);
 const q=queueFromScenePlan(planLongformQueue({targetSeconds:10,beatSeconds:5,sourceImageUrl:'https://example.com/a.png'}),plan,true);
 assert.deepEqual(q.beats.map(b=>b.seconds),[3,7]);assert.ok(q.beats.every(b=>b.audio));assert.equal(q.beats[1].source_image_url,'');assert.equal(estimateLongformQueue(q).planned_seconds,10);
});
test('invalid plans cannot turn into jobs',()=>{
 for(const scenes of [[],[{prompt:'x',seconds:1}],[{prompt:'x',seconds:2.5}],[{prompt:'',seconds:10}],[{prompt:'x',seconds:31}]])assert.throws(()=>parseScenePlan({scenes},180));
 assert.equal(parseScenePlan({scenes:[{prompt:'One turn toward camera.',seconds:5}]},180).scenes.length,1);
});
test('typing preserves draft identity; rendered edits invalidate downstream only',()=>{
 const q=planLongformQueue({targetSeconds:15,beatSeconds:5,sourceImageUrl:'https://example.com/a.png',script:'One.\nTwo.\nThree.'});
 const draft=reconcileSceneEdits(q,{...q,beats:q.beats.map((b,i)=>i===1?{...b,prompt:'edited'}:b)});
 assert.equal(draft.beats[1].id,q.beats[1].id);
 q.beats=q.beats.map((b,i)=>({...b,status:'approved',job_id:`job${i}`,last_frame_url:`frame${i}`}));
 const edited=reconcileSceneEdits(q,{...q,beats:q.beats.map((b,i)=>i===1?{...b,seconds:3}:b)});
 assert.equal(edited.beats[0],q.beats[0]);assert.equal(edited.beats[1].status,'draft');assert.notEqual(edited.beats[1].id,q.beats[1].id);assert.equal(edited.beats[1].source_image_url,'frame0');assert.equal(edited.beats[2].job_id,'');
});

test('manual lines set the target instead of duplicating scenes to fill an old target',()=>{
 const old=planLongformQueue({targetSeconds:180,beatSeconds:5,sourceImageUrl:'https://example.com/source.png'});
 const next=queueFromManualScenePlan({...old,provider:'modal',script:'# notes\nFirst shot. Several sentences stay together.\n\nSecond shot.\nThird shot.\nFourth shot.'});
 assert.equal(next.target_seconds,20);assert.equal(next.beats.length,4);assert.equal(next.provider,'modal');
 assert.equal(next.beats[0].prompt,'First shot. Several sentences stay together.');
 assert.equal(old.target_seconds,180);assert.equal(next.beats[3].prompt,'Fourth shot.');
 const single=queueFromManualScenePlan({...old,script:'One scene.'});assert.equal(single.target_seconds,5);assert.equal(single.beats.length,1);
});
test('manual plans give actionable errors for empty text and real limits',()=>{
 const q=planLongformQueue({targetSeconds:180,beatSeconds:5,sourceImageUrl:'https://example.com/source.png'});
 assert.throws(()=>queueFromManualScenePlan({...q,script:' \n# comments only'}),/Enter at least one scene/);
 assert.throws(()=>queueFromManualScenePlan({...q,script:Array(121).fill('Scene.').join('\n')}),/120 scenes/);
 assert.throws(()=>queueFromManualScenePlan({...q,provider:'modal',beat_seconds:15,script:'Scene.'}),/Set the default segment length to 5/);
});
