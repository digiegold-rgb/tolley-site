'use client';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
export default function Controls({id,paused,coordinator=false,endpoint='/api/hq/housing-acquisition'}:{id?:string;paused?:boolean;coordinator?:boolean;endpoint?:string}) {
 const [message,setMessage]=useState(''); const [busy,setBusy]=useState(false); const router=useRouter();
 async function save(value:string){setBusy(true);try{
 const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(id?{action:'outcome',id,outcome:value}:{action:coordinator?'coordinator-pause':'pause',paused:!paused})});
 if(!r.ok)throw new Error('Save failed');setMessage('Saved');router.refresh();
 }catch{setMessage('Unable to save. Try again.');}finally{setBusy(false);}}
 return <div className="space-x-2">{id?<select aria-label="Record contact outcome" disabled={busy} value="" onChange={e=>void save(e.target.value)} className="rounded border p-2"><option value="" disabled>Record outcome</option>{['conversation','appointment','closed','replied','bounced','stop'].map(v=><option key={v}>{v}</option>)}</select>:<button disabled={busy} className="rounded border p-3" onClick={()=>void save('')}>{paused?'Enable':'Pause'} {coordinator?'hourly coordinator':'email queue'}</button>}<span role="status">{message}</span></div>;
}
