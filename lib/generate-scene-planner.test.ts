import assert from 'node:assert/strict';
import {test} from 'node:test';
import {scenePlannerRequest} from './generate-scene-planner';
import {qwenChatCompletion} from './qwen-vllm';
import {parseScenePlan} from './generate-scene-plan';

for (const [renderer,ltx,seconds] of [['Spark LTX-2.5',true,5],['Spark LTX-2.5',true,10],['Spark Wan',false,5],['Modal Wan',false,5]] as const) {
  test(`${renderer} ${seconds}s uses a valid Qwen template and exact timing constraints`, async()=>{
    const request=scenePlannerRequest({target:seconds*3,fixedSeconds:seconds,renderer,ltx,message:'Continue walking through the garden.',inference:'A prior scene.',history:[{role:'user',content:'Start by the gate.'},{role:'assistant',content:'Three scenes.'}]});
    assert.equal(request.messages[0].role,'system');
    assert.equal(request.messages.filter(m=>m.role==='system').length,1);
    assert.match(request.messages[0].content,/Do not add filler scenes/);
    assert.match(request.messages[0].content,/at most 3 scenes/);
    const schema=request.responseFormat.json_schema.schema as any;
    assert.equal(schema.properties.scenes.minItems,1);
    assert.equal(schema.properties.scenes.maxItems,3);
    assert.deepEqual(schema.properties.scenes.items.properties.seconds.enum,[seconds]);
    const result=await qwenChatCompletion(request.messages,{
      env:{QWEN_VLLM_BASE_URL:'http://localhost:8356/v1'},responseFormat:request.responseFormat,
      fetchImpl:async(_url,init)=>{
        const body=JSON.parse(String(init?.body));
        // Reproduce the live template's rejection of a second system message.
        if(body.messages.slice(1).some((m:{role:string})=>m.role==='system')) return Response.json({error:'System message must be at the beginning.'},{status:400});
        assert.equal(body.response_format.type,'json_schema');
        return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({scenes:Array.from({length:3},(_,i)=>({prompt:`Connected shot ${i+1}.`,seconds}))})}}]});
      },
    });
    assert.equal(parseScenePlan(JSON.parse(result.text),seconds*3).scenes.length,3);
    assert.equal(result.finishReason,'stop');
  });
}
test('fal retains variable durations and original conversation context',()=>{
  const request=scenePlannerRequest({target:17,renderer:'fal',ltx:false,message:'Revise the ending.',inference:'Existing draft.',history:[{role:'system',content:'Stale instruction'},{role:'user',content:'Earlier idea.'}]});
  assert.equal(request.messages.filter(m=>m.role==='system').length,1);
  assert.equal(request.messages[1].content,'Earlier idea.');
  assert.match(request.messages.at(-1)!.content,/Existing draft/);
  const schema=request.responseFormat.json_schema.schema as any;
  assert.equal(schema.properties.scenes.items.properties.seconds.minimum,2);
  assert.equal(schema.properties.scenes.items.properties.seconds.maximum,30);
});
test('Qwen exposes truncated completions so the planner does not mistake them for a complete plan',async()=>{
  const result=await qwenChatCompletion([{role:'user',content:'Draft scenes.'}],{env:{QWEN_VLLM_BASE_URL:'http://localhost:8356'},fetchImpl:async()=>Response.json({choices:[{finish_reason:'length',message:{content:'{"scenes":['}}]})});
  assert.equal(result.finishReason,'length');
});
