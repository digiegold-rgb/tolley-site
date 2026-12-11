'use client';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import type {SavedDossier} from '@/lib/client-dossiers/store';
import type {Band,DossierInput} from '@/lib/client-dossiers/estimate';
type Row=Omit<SavedDossier,'createdAt'|'updatedAt'|'approvedAt'>&{createdAt:string;updatedAt:string;approvedAt:string|null};
const dollars=(n:number)=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}).format(Math.round(n/100)*100);
const band=(v:Band|null)=>v?`${dollars(v.low)} – ${dollars(v.high)}`:'Unresolved';
const inputClass='block w-full rounded border bg-transparent p-2';
export default function Workspace({rows,today,prefill,endpoint='/api/hq/client-dossiers'}:{rows:Row[];today:string;prefill:{inquiryId:string|null;name:string};endpoint?:string}){
 const router=useRouter(),[editing,setEditing]=useState<Row|null>(null),[formKey,setFormKey]=useState(0),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const [retry,setRetry]=useState<{body:string;id:string}|null>(null);
 const seed:Partial<DossierInput>=editing?.input||{...prefill,asOf:today,requestDate:today,valueDate:today,loanMode:'unknown',loanChanges:'unknown',rateMode:'pmms',termMonths:360};
 function field(label:string,key:keyof DossierInput,type='text',required=false){return <label className="block">{label}<input className={inputClass} name={key} type={type} step={type==='number'?'any':undefined} required={required} max={type==='date'?today:undefined} defaultValue={typeof seed[key]==='number'||typeof seed[key]==='string'?String(seed[key]):''}/></label>;}
 async function command(value:Record<string,unknown>){
  const body=JSON.stringify(value),requestId=retry?.body===body?retry.id:crypto.randomUUID();setRetry({body,id:requestId});
  const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...value,requestId})});
  const result=await r.json();if(!r.ok)throw Error(typeof result.error==='string'?result.error:'Unable to save; review input dates and amounts.');
  setRetry(null);router.refresh();return result;
 }
 async function save(event:React.FormEvent<HTMLFormElement>){
  event.preventDefault();setBusy(true);setMessage('');const data=new FormData(event.currentTarget);
  const str=(k:string)=>String(data.get(k)||'').trim(),num=(k:string)=>str(k)===''?null:Number(str(k));
  const input={name:str('name'),address:str('address'),analysisRequested:data.get('analysisRequested')==='on',requestEvidence:str('requestEvidence'),requestDate:str('requestDate'),inquiryId:str('inquiryId')||null,asOf:str('asOf'),valueLow:num('valueLow'),valueMid:num('valueMid'),valueHigh:num('valueHigh'),valueSource:str('valueSource'),valueDate:str('valueDate'),valueConfidence:str('valueConfidence'),loanMode:str('loanMode'),principal:num('principal'),purchasePrice:num('purchasePrice'),loanDate:str('loanDate')||null,loanSource:str('loanSource'),loanChanges:str('loanChanges'),rateMode:str('rateMode'),rate:num('rate'),termMonths:num('termMonths'),otherLiens:num('otherLiens'),sellingCostPercent:num('sellingCostPercent'),sellingCostsSource:str('sellingCostsSource'),ownerAsk:num('ownerAsk'),timeline:str('timeline'),notes:str('notes'),draft:str('draft')||null};
  try{await command({action:'save',id:editing?.id||null,expectedVersion:editing?.currentVersion||0,input});setEditing(null);setFormKey(k=>k+1);setMessage('Saved a new analysis version. Review its assumptions and draft below.');}catch(e){setMessage(e instanceof Error?e.message:'Save failed');}finally{setBusy(false);}
 }
 async function record(event:React.FormEvent<HTMLFormElement>,row:Row){
  event.preventDefault();setBusy(true);const f=new FormData(event.currentTarget);
  try{await command({action:'event',id:row.id,expectedVersion:row.currentVersion,kind:String(f.get('kind')),note:String(f.get('note')||'')});setMessage('Review or outcome recorded.');}catch(e){setMessage(e instanceof Error?e.message:'Save failed');}finally{setBusy(false);}
 }
 const select=(label:string,key:keyof DossierInput,choices:[string,string][]) => <label>{label}<select aria-label={label} name={key} className={inputClass} defaultValue={String(seed[key]||choices[0][0])}>{choices.map(([value,title])=><option key={value} value={value}>{title}</option>)}</select></label>;
 return <div className="space-y-6">
 <details open={editing!==null||rows.length===0}><summary className="cursor-pointer text-xl">Prepare or revise an analysis</summary><form key={formKey} onSubmit={save} className="housing-panel space-y-5" id="dossier-editor">
 <h2 className="text-2xl">{editing?'Revise requested analysis':'Prepare a requested analysis'}</h2>
 <p>Use facts the client shared or authorized for this analysis. Blank amounts stay unknown. Saving creates an internal version; messages are not sent.</p>
 <fieldset className="grid gap-3 sm:grid-cols-2"><legend className="mb-2 text-xl">Client request</legend>
 {field('Client name','name','text',true)}{field('Property address supplied by client','address','text',true)}{field('Request date','requestDate','date',true)}{field('Analysis date','asOf','date',true)}
 <label className="sm:col-span-2">Request and permission evidence<textarea className={inputClass} name="requestEvidence" required minLength={10} maxLength={1500} defaultValue={seed.requestEvidence} placeholder="Record what the client asked you to analyze and where they provided or authorized the inputs."/></label>
 <label className="sm:col-span-2"><input type="checkbox" name="analysisRequested" required/> I confirm the client requested this property analysis and provided or authorized its inputs.</label>
 <input name="inquiryId" type="hidden" value={seed.inquiryId||''}/>{seed.inquiryId&&<p>Linked to the original housing inquiry.</p>}
 </fieldset>
 <fieldset className="grid gap-3 sm:grid-cols-3"><legend className="mb-2 text-xl">Reviewed value range</legend>
 {field('Low value ($)','valueLow','number',true)}{field('Middle value ($)','valueMid','number',true)}{field('High value ($)','valueHigh','number',true)}
 {field('Value evidence date','valueDate','date',true)}{select('Value confidence','valueConfidence',[['low','Low'],['medium','Medium'],['high','High']])}
 <label className="sm:col-span-3">Value source and comparable-sale references<textarea name="valueSource" className={inputClass} required minLength={5} maxLength={1000} defaultValue={seed.valueSource} placeholder="Your reviewed CMA or valuation source, dates and comp references. These values are entered by you."/></label>
 </fieldset>
 <fieldset className="grid gap-3 sm:grid-cols-2"><legend className="mb-2 text-xl">Loan evidence or requested scenarios</legend>
 {select('Loan basis','loanMode',[['unknown','Unknown — ask client'],['current_balance','Supplied current principal'],['original_loan','Supplied original loan'],['purchase_scenario','Requested illustrative borrowing scenarios']])}
 {field('Principal ($; zero only if explicitly known)','principal','number')}{field('Supplied purchase price ($; scenario mode only)','purchasePrice','number')}{field('Principal evidence date / loan origination date','loanDate','date')}
 {field('Loan evidence source or stated assumptions','loanSource')}
 {select('Changes since original loan','loanChanges',[['unknown','Not yet confirmed'],['none_reported','Client reports no subsequent loan changes'],['later_loan','Later loan / refinance / extra borrowing needs review']])}
 {select('Rate basis for original-loan/scenario mode','rateMode',[['pmms','Historical PMMS market scenario'],['provided','Explicit supplied rate assumption']])}{field('Supplied annual rate (%)','rate','number')}{field('Loan term (months)','termMonths','number',true)}{field('Other liens ($; blank = unknown)','otherLiens','number')}
 <p className="sm:col-span-2">PMMS is a market average with an illustrative range, not evidence of a client’s actual rate. Unknown or later loan changes block original-loan estimates. No private financial attributes are inferred from social profiles.</p>
 </fieldset>
 <fieldset className="grid gap-3 sm:grid-cols-2"><legend className="mb-2 text-xl">Pricing conversation</legend>
 {field('Client’s volunteered asking price ($)','ownerAsk','number')}{field('Explicit total selling-cost assumption (%)','sellingCostPercent','number')}{field('Selling-cost assumption source','sellingCostsSource')}{field('Client’s stated timeline','timeline')}
 <label>Questions and verification notes<textarea name="notes" className={inputClass} maxLength={2000} defaultValue={seed.notes}/></label>
 <label>Appointment invitation draft (optional)<textarea name="draft" className={inputClass} maxLength={2500} defaultValue={seed.draft||''} placeholder="Leave blank for a neutral appointment invitation. Review before using."/></label>
 </fieldset>
 <button disabled={busy} className="rounded border px-4 py-3">Save analysis version</button> {editing&&<button type="button" className="rounded border px-4 py-3" onClick={()=>{setEditing(null);setFormKey(k=>k+1);}}>Start another analysis</button>}
 </form></details>
 <p role="status" className="whitespace-pre-wrap">{message}</p>
 <h2 className="text-2xl">Saved dossiers</h2>{!rows.length&&<p>No client analyses saved yet. No example clients have been added.</p>}
 {rows.map(r=><article key={r.id} className="housing-panel space-y-3" id={`dossier-${r.id}`}>
 <h3 className="text-xl">{r.input.name} · {r.input.address}</h3><p>Version {r.currentVersion} · {r.status} · analysis as of {r.input.asOf} · {r.estimate.confidence} confidence</p>
 <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2"><div><dt>Supplied property value range</dt><dd>{band(r.estimate.value)}</dd></div><div><dt>Principal balance scenario</dt><dd>{band(r.estimate.balance)}</dd></div><div><dt>Equity scenario, if liens are known</dt><dd>{band(r.estimate.equity)}</dd></div><div><dt>Illustrative break-even sale price</dt><dd>{band(r.estimate.breakEven)}</dd></div></dl>
 {r.estimate.gap&&<p>Asking price is {r.estimate.gap.position}; {dollars(r.estimate.gap.amount)} relative to the supplied middle value.</p>}
 <p>{r.estimate.notice}</p><p><strong>Next step:</strong> {r.estimate.nextStep}</p>
 {r.estimate.limiting.length>0&&<p>Limited by: {r.estimate.limiting.join('; ')}.</p>}
 <ul className="list-disc pl-5">{[...r.estimate.missing,...r.estimate.warnings].map(x=><li key={x}>{x}</li>)}</ul>
 <details><summary>Evidence and assumptions</summary><p>Request: {r.input.requestDate} · {r.input.requestEvidence}</p><p>Value: {r.input.valueDate} · {r.input.valueSource}</p><p>Loan: {r.input.loanDate||'unknown date'} · {r.input.loanSource||'unknown source'}</p><p>Costs: {r.input.sellingCostPercent===null?'unknown':`${r.input.sellingCostPercent}%`} · {r.input.sellingCostsSource}</p><p>Client timeline: {r.input.timeline||'not provided'}</p><p>Notes: {r.input.notes||'none'}</p><ul>{r.estimate.assumptions.map(x=><li key={x}>{x}</li>)}</ul>{r.estimate.rateEvidence&&<p>Historical rate source: Freddie Mac PMMS · retrieved {String(r.estimate.rateEvidence.retrievedAt)} · month {String(r.estimate.rateEvidence.month)}</p>}</details>
 <p className="whitespace-pre-wrap rounded border p-3">{r.estimate.draft}</p><p>{r.approvedVersion===r.currentVersion?'Approved for manual use':'Draft awaiting your review'} · nothing sent by this workspace.</p>
 {r.status==='active'&&<><button disabled={busy} className="rounded border p-2" onClick={()=>{setEditing(r);setFormKey(k=>k+1);document.getElementById('dossier-editor')?.scrollIntoView({behavior:'smooth'});}}>Edit inputs or draft</button>
 <form onSubmit={e=>void record(e,r)} className="flex flex-wrap gap-2"><label>Review or outcome<select className={inputClass} name="kind">{['approved','conversation','appointment','listed','sold','declined','other_agent','no_response','withdrawn'].map(k=><option key={k}>{k}</option>)}</select></label><label>Outcome note<input name="note" className={inputClass} maxLength={1500}/></label><button disabled={busy} className="rounded border p-2">Record review / outcome</button></form></>}
 <History id={r.id} endpoint={endpoint}/>
 </article>)}
 </div>;
}
function History({id,endpoint}:{id:string;endpoint:string}){
 const [history,setHistory]=useState<{versions:Array<{version:number;input:DossierInput;estimate:Row['estimate'];createdAt:string}>;events:Array<{version:number;kind:string;note:string;createdAt:string}>}|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 async function load(){setBusy(true);try{const r=await fetch(endpoint+'?id='+encodeURIComponent(id));if(!r.ok)throw Error();setHistory(await r.json());setError('');}catch{setError('History unavailable. Reopen to retry.');}finally{setBusy(false);}}
 return <details><summary onClick={()=>{if(!busy)void load();}}>Version and outcome history</summary>{error&&<p>{error}</p>}{busy&&<p>Loading history…</p>}{history&&<div className="space-y-3 py-3"><h4>Recorded outcomes and reviews</h4>{history.events.length?history.events.map((e,i)=><p key={i}>Recorded: {e.kind.replaceAll('_',' ')} · version {e.version} · {e.createdAt.slice(0,10)}{e.note?` · ${e.note}`:''}</p>):<p>No reviews or outcomes recorded.</p>}<h4>Earlier analysis versions</h4>{history.versions.map(v=><details key={v.version} className="rounded border p-3"><summary>Version {v.version} · {v.createdAt.slice(0,10)} · {v.estimate.confidence}</summary><p>Value: {band(v.estimate.value)} · equity scenario: {band(v.estimate.equity)}</p><p>Request evidence: {v.input.requestEvidence}</p><p>Value source: {v.input.valueSource} · {v.input.valueDate}</p><p>Loan source: {v.input.loanSource||'not supplied'} · {v.input.loanDate||'unknown date'}</p><p>Cost assumption source: {v.input.sellingCostsSource||'not supplied'}</p><p>Next step at that time: {v.estimate.nextStep}</p><p className="whitespace-pre-wrap">Draft: {v.estimate.draft}</p></details>)}</div>}</details>;
}
