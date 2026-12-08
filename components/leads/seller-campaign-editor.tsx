'use client';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
export default function SellerCampaignEditor({campaigns}:{campaigns:{id:string;version:number;status:string;config:{name:string}}[]}){
 const router=useRouter();const [message,setMessage]=useState('');const [busy,setBusy]=useState(false);
 async function command(value:unknown){setBusy(true);setMessage('');try{
 const r=await fetch('/api/hq/seller-campaigns',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(value)});const v=await r.json();if(!r.ok)throw new Error(v.error||'Could not save');setMessage('Saved.');router.refresh();
 }catch(e){setMessage(e instanceof Error?e.message:'Could not save');}finally{setBusy(false);}}
 const steps=[{day:0,channel:'email',subject:'A plan for selling your home',body:'Hi {{name}}, I’m Jared with Your KC Homes, brokered by United Real Estate KC. I can help you explore a price range, estimated proceeds and what to prepare before selling. Would a personal selling plan be useful? {{planUrl}}'},
 {day:3,channel:'email',subject:'Your selling options',body:'If you are still considering selling, we can compare preparation options and work backward from your ideal moving date. Request a personal selling plan: {{planUrl}}'},
 {day:8,channel:'email',subject:'Here when you need a selling plan',body:'I’ll leave it here. When you want to discuss a sale, reply with your timing or request your selling plan: {{planUrl}}'}];
 return <section className="rounded-2xl border border-white/15 p-6"><h2 className="text-xl font-semibold">Your seller campaigns</h2><p className="mt-2 text-white/60">Review the offer and messages before approving. Five new prospects and fifteen messages per day maximum. Sending remains disabled until delivery validation is complete.</p>
 <details className="my-5"><summary className="cursor-pointer text-teal-300">Preview the selling-plan campaign</summary>{steps.map(s=><article key={s.day} className="mt-4 border-l border-teal-400/40 pl-4"><h3>Day {s.day} · {s.subject}</h3><p className="mt-2 text-sm text-white/70">{s.body}</p></article>)}</details>
 <button disabled={busy} onClick={()=>command({action:'save',expectedVersion:0,config:{name:'Personal selling plan',offer:'personalized_selling_plan',cities:['Independence','Kansas City'],newProspectsPerDay:5,messagesPerDay:15,steps}})} className="rounded-lg bg-teal-300 px-4 py-2 font-semibold text-black disabled:opacity-50">Save campaign draft</button>
 {campaigns.map(c=><article key={c.id} className="mt-5 flex flex-wrap items-center gap-4 border-t border-white/10 pt-4"><span>{c.config.name} · version {c.version} · {c.status}</span><button disabled={busy} className="text-teal-300 underline" onClick={()=>command({action:'approve',id:c.id,expectedVersion:c.version})}>Approve this version</button><button disabled={busy} className="text-white/70 underline" onClick={()=>command({action:'pause',id:c.id,expectedVersion:c.version})}>Pause</button></article>)}
 <p role="status" className="mt-3">{message}</p></section>;
}
