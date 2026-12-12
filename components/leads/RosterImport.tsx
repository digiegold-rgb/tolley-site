"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
type Preview={checksum:string;rows:number;duplicateEmails:number;staleRows:number;activeRows:number;nonIndividualRows:number};
type Batch={source:string;createdAt:string;_count:{records:number}};
export default function RosterImport(){
  const [directory,setDirectory]=useState<{members:number;emails:number;licenses:number;checkedAt:string|null;fresh:boolean;mlsPaused:boolean|null}|null>(null);
  const [csv,setCsv]=useState(""),[source,setSource]=useState(""),[trusted,setTrusted]=useState(false),[preview,setPreview]=useState<Preview|null>(null),[message,setMessage]=useState(""),[busy,setBusy]=useState(false),[batch,setBatch]=useState<Batch|null>(null);
  useEffect(()=>{fetch("/api/hq/tagent-roster").then(async r=>{if(!r.ok)throw new Error("Unable to load current roster");const data=await r.json();setBatch(data.batch);setDirectory(data.directory??null);}).catch(e=>setMessage(e.message));},[]);
  async function submit(mode:"preview"|"import"){
    setBusy(true);setMessage("");try{
      const r=await fetch("/api/hq/tagent-roster",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({csv,source,mode,trusted,checksum:preview?.checksum})});const data=await r.json();if(!r.ok)throw new Error(data.error);
      if(mode==="preview")setPreview(data);else {setMessage(`Imported ${data.rows} records. ${data.invalidated} automatic approvals require renewed verification.`);setPreview(null);setCsv("");setTrusted(false);const status=await fetch("/api/hq/tagent-roster");if(status.ok)setBatch((await status.json()).batch);}
    }catch(e){setMessage(e instanceof Error?e.message:"Import failed");}finally{setBusy(false);}
  }
  if(directory)return <section className="border rounded p-4 space-y-3"><h2 className="text-xl">Connected Heartland directory</h2><p>{directory.members.toLocaleString()} agents · {directory.emails.toLocaleString()} emails · {directory.licenses.toLocaleString()} license fields</p><p>{directory.fresh&&directory.mlsPaused===false?"Current daily directory is connected to account verification.":"Directory refresh or MLS permission needs attention. Automatic verification is paused."}</p><p>Last successful check: {directory.checkedAt?new Date(directory.checkedAt).toLocaleString():"unavailable"}. Email confirmation and an independent state-license match are still required. Missing, shared or ambiguous records go to this review queue.</p><Link className="underline" href="/leads/admin/agents">Open private agent directory</Link><p>No CSV upload is needed while the directory is connected.</p></section>;
  return <section className="border rounded p-4 space-y-3"><h2 className="text-xl">Trusted agent roster</h2><p>{batch?`${batch._count.records} records · ${batch.source} · imported ${new Date(batch.createdAt).toLocaleDateString()}`:"No roster imported. Applications remain available for manual review."}</p>
    <p>Upload a complete CSV snapshot. A replacement invalidates previous automatic approvals and email links. Missing, stale, shared-email and unmatched entries go to manual review.</p>
    <a download="tagent-roster-template.csv" className="underline" href="/templates/tagent-roster.csv">Download CSV template</a>
    <p className="text-sm">heartland_status: active / inactive / unknown. email_type: individual / shared / unknown. last_updated: YYYY-MM-DD, when membership and contact information were checked. Records older than 30 days cannot auto-approve. MO and KS supported; Kansas state lookup currently requires manual review.</p>
    <label className="block">Source of these records<input className="block rounded border bg-white text-slate-900 p-2 w-full" value={source} maxLength={300} onChange={e=>{setSource(e.target.value);setPreview(null);setTrusted(false);}} placeholder="e.g. Heartland roster export, verified December 12"/></label>
    <input type="file" accept=".csv,text/csv" disabled={busy} onChange={async e=>{setPreview(null);setTrusted(false);setCsv("");const file=e.target.files?.[0];if(!file)return;if(file.size>8_000_000){setMessage("Maximum CSV size is 8 MB");return;}try{setCsv(await file.text());setMessage("");}catch{setMessage("Unable to read file");}}}/>
    <button className="block underline" disabled={busy||!csv||!source.trim()} onClick={()=>void submit("preview")}>Preview import</button>
    {preview&&<><p>{preview.rows} records; {preview.activeRows} active; {preview.staleRows} stale; {preview.duplicateEmails} repeated email addresses; {preview.nonIndividualRows} non-individual emails.</p><label className="block"><input type="checkbox" checked={trusted} onChange={e=>setTrusted(e.target.checked)}/> I trust this source and confirm this file is the complete roster snapshot to use for verification.</label><button disabled={busy||!trusted} onClick={()=>void submit("import")}>Replace active roster</button></>}
    <p role="status">{message}</p>
  </section>;
}
