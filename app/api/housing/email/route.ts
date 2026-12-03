import { manage } from "@/lib/acquisition/store";
import { rateLimitByIp } from "@/lib/rate-limit";
export async function POST(req:Request) {
  const limited=await rateLimitByIp(req,'housing:email-preference',20,600); if(limited)return limited;
  const form=await req.formData(); const token=String(form.get('token')||''); const action=form.get('action');
  if(action!=='stop' && action!=='confirm') return new Response('Invalid action',{status:400});
  const saved=await manage(token,action);
  return new Response(saved ? action==='stop'?'These emails have been stopped.':'Your email preference is saved.':'Link unavailable.',{status:saved?200:404,headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'}});
}
