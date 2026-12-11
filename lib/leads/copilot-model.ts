import {logLlmUsage} from '@/lib/llm-usage';
import {localResearchModel} from './property-research-copilot';
export async function tagentCompletion(messages:{role:string;content:string}[],opts:{maxTokens?:number;temperature?:number;userId?:string;route?:string;type?:string}={}){
 if(!localResearchModel())throw Error('T-Agent model is not configured');
 const start=Date.now();
 const r=await fetch(process.env.LLM_PUBLIC_CHAT_URL!,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+process.env.PROPERTY_RESEARCH_LLM_KEY},body:JSON.stringify({model:process.env.LLM_PUBLIC_CHAT_MODEL,messages,max_tokens:opts.maxTokens??700,temperature:opts.temperature??.6,disable_fallbacks:true,fallbacks:[],max_fallbacks:0,chat_template_kwargs:{enable_thinking:false}}),signal:AbortSignal.timeout(30000),redirect:'error'});
 if(!r.ok)throw Error('T-Agent model unavailable');const data=await r.json();const text=String(data.choices?.[0]?.message?.content||'').replace(/<think>[\s\S]*?<\/think>/g,'').trim();if(!text)throw Error('T-Agent model returned no response');
 const tokensUsed=Number(data.usage?.total_tokens||0),latencyMs=Date.now()-start;
 if(opts.userId)void logLlmUsage({userId:opts.userId,type:opts.type||'leads-copilot',provider:'vllm-local',model:process.env.LLM_PUBLIC_CHAT_MODEL,location:'dgx-spark',endpoint:process.env.LLM_PUBLIC_CHAT_URL,route:opts.route,promptTokens:data.usage?.prompt_tokens||0,completionTokens:data.usage?.completion_tokens||0,tokensApprox:tokensUsed,latencyMs,statusCode:r.status});
 return {text,tokensUsed,latencyMs};
}
