import assert from 'node:assert/strict';
import {test} from 'node:test';
import {parseScenePlan,queueFromScenePlan} from './generate-scene-plan';
import {planLongformQueue,reconcileSceneEdits,estimateLongformQueue} from './generate-longform';
test('mixed durations and connected prose are preserved, with explicit audio',()=>{
 const plan=parseScenePlan({scenes:[{prompt:'She smiles. Then waves.',seconds:3},{prompt:'She turns slowly.',seconds:7}]},10);
 const q=queueFromScenePlan(planLongformQueue({targetSeconds:10,beatSeconds:5,sourceImageUrl:'https://example.com/a.png'}),plan,true);
 assert.deepEqual(q.beats.map(b=>b.seconds),[3,7]);assert.ok(q.beats.every(b=>b.audio));assert.equal(q.beats[1].source_image_url,'');assert.equal(estimateLongformQueue(q).planned_seconds,10);
});
test('invalid plans cannot turn into jobs',()=>{
 for(const scenes of [[],[{prompt:'x',seconds:1}],[{prompt:'x',seconds:2.5}],[{prompt:'',seconds:10}],[{prompt:'x',seconds:9}]])assert.throws(()=>parseScenePlan({scenes},10));
});
test('typing preserves draft identity; rendered edits invalidate downstream only',()=>{
 const q=planLongformQueue({targetSeconds:15,beatSeconds:5,sourceImageUrl:'https://example.com/a.png'});
 const draft=reconcileSceneEdits(q,{...q,beats:q.beats.map((b,i)=>i===1?{...b,prompt:'edited'}:b)});
 assert.equal(draft.beats[1].id,q.beats[1].id);
 q.beats=q.beats.map((b,i)=>({...b,status:'approved',job_id:`job${i}`,last_frame_url:`frame${i}`}));
 const edited=reconcileSceneEdits(q,{...q,beats:q.beats.map((b,i)=>i===1?{...b,seconds:3}:b)});
 assert.equal(edited.beats[0],q.beats[0]);assert.equal(edited.beats[1].status,'draft');assert.notEqual(edited.beats[1].id,q.beats[1].id);assert.equal(edited.beats[1].source_image_url,'frame0');assert.equal(edited.beats[2].job_id,'');
});
