"use client";
import { useCallback,useEffect,useState, type ReactNode } from "react";
import Link from "next/link";
import AutomationPanel from "./automation-panel";

type Row={id:string;propertyAddress:string|null;ownerName:string|null;stage:string;business:string;saleDate:string|null;priorityScore:number;leadId:string|null;dealId:string|null;mailingAddress:string|null;parcelKey:string|null;verifiedAt:string|null;sourceType:string};
type Touch={id:string;channel:string;recipient:string;subject:string|null;body:string;status:string;approvedBy:string|null;failure:string|null};
type Task={id:string;label:string;dueAt:string|null;status:string};
type Details=Row & {notices:{id:string;sourceUrl:string;rawText:string;fields:Record<string,unknown>;status:string;revisions:{id:string;rawText:string;createdAt:string}[]}[];phones:{registry:Record<string,{listed:boolean;fresh:boolean;asOf:string}>;e164:string;federalDnc:boolean|null;stateDnc:boolean|null;litigator:boolean|null;scrubbedAt:string|null;consentSms:boolean;consentCall:boolean}[];emails:{email:string;consent:boolean;unsubscribed:boolean}[];touches:Touch[];tasks:Task[];contracts:{id:string;kind:string;documentRef:string;signedAt:string|null}[];receipts:{id:string;receiptRef:string;amountCents:number}[];traces:{id:string;vendor:string;status:string;count:number;maxCostCents:number}[];events:{id:string;kind:string;actor:string;createdAt:string;evidence:unknown}[]};
type Summary={opportunities:Row[];revenueCents:number;due:(Task&{pipelineId:string;pipeline:{propertyAddress:string|null}})[];funnel:{stage:string;_count:{_all:number}}[];liveSms:boolean;liveCalls:boolean;sellerLeads:{id:string;name:string;address:string|null;stage:string}[];signals:{key:string;label:string}[]};
const date=(s:string|null,calendar=false)=>s?new Date(s).toLocaleDateString(undefined,calendar?{timeZone:"UTC"}:undefined):"Not stated";
const money=(c:number)=>(c/100).toLocaleString("en-US",{style:"currency",currency:"USD"});
const label=(s:string)=>s.replaceAll("_"," ");
function Field({name,title,type="text",value,required=true,placeholder}:{name:string;title:string;type?:string;value?:string|number;required?:boolean;placeholder?:string}){return <label className="fc-field"><span>{title}</span><input name={name} aria-label={title} type={type} defaultValue={value} required={required} placeholder={placeholder} min={type==="number"?0:undefined} step={type==="number"?"any":undefined}/></label>;}
function Select({name,title,options,value,labels}:{name:string;title:string;options:string[];value?:string;labels?:Record<string,string>}){return <label className="fc-field"><span>{title}</span><select name={name} aria-label={title} defaultValue={value||""} required><option value="" disabled>Select</option>{options.map(o=><option key={o} value={o}>{labels?.[o]||label(o)}</option>)}</select></label>;}
function Area({name,title,value,placeholder}:{name:string;title:string;value?:string;placeholder?:string}){return <label className="fc-field fc-wide"><span>{title}</span><textarea name={name} aria-label={title} defaultValue={value} placeholder={placeholder} required rows={5}/></label>;}
function Card({ title, children, id }: { title: string; children: ReactNode; id?: string }) {
 return <section className="fc-card" id={id}><h2>{title}</h2>{children}</section>;
}
function SecondaryCard({ title, children }: { title: string; children: ReactNode }) {
 return <details className="fc-card fc-secondary"><summary>{title}</summary><div>{children}</div></details>;
}
function nextAction(detail: Details) {
 if (["closed_won", "closed_lost", "dismissed", "do_not_contact", "merged"].includes(detail.stage)) {
  return { text: "Review the recorded outcome and any receipts.", href: "#foreclosure-close", label: "View outcome" };
 }
 if (!detail.verifiedAt) {
  return { text: "Verify the property match and living contact before adding the contact to CRM.", href: "#foreclosure-verify-form", label: "Open verification form" };
 }
 if (!detail.leadId) {
  return { text: "Link the verified contact to CRM.", href: "#foreclosure-verify", label: "View verification" };
 }
 if (detail.tasks.some(task => task.status === "proposed")) {
  return { text: "Review proposed tasks and confirm the deadlines that apply.", href: "#foreclosure-deadlines", label: "Review proposed tasks" };
 }
 if (detail.touches.some(touch => ["draft", "approved"].includes(touch.status))) {
  return { text: "Review the exact message and check contact permission before outreach.", href: "#foreclosure-messages", label: "Review messages" };
 }
 return { text: "Review contact permissions, or record the next appointment or deadline.", href: "#foreclosure-permissions", label: "Review contact permissions" };
}
function Form({title,button,children,submit,busy,id}:{title:string;button:string;children:ReactNode;submit:(data:FormData)=>Promise<void>;busy:boolean;id?:string}){return <details className="fc-form" id={id}><summary>{title}</summary><form onSubmit={async e=>{e.preventDefault();const f=e.currentTarget;await submit(new FormData(f));}}><div className="fc-grid">{children}</div><button disabled={busy} type="submit">{button}</button></form></details>;}
const str=(f:FormData,k:string)=>String(f.get(k)||"").trim();
const iso=(f:FormData,k:string)=>new Date(str(f,k)).toISOString();
export default function Workspace(){
 const [summary,setSummary]=useState<Summary|null>(null),[selected,setSelected]=useState<string|null>(null),[loadedDetail,setDetail]=useState<Details|null>(null);
 const [openedAt] = useState(() => Date.now());
 const [error,setError]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false),[filter,setFilter]=useState("");
 const request=useCallback(async(path:string,init?:RequestInit)=>{const r=await fetch(path,init);const j=await r.json();if(!r.ok)throw new Error(j.error||"Request failed");return j;},[]);
 const reload=useCallback(async()=>{setSummary(await request("/api/hq/foreclosure"));if(selected)setDetail((await request(`/api/hq/foreclosure?id=${encodeURIComponent(selected)}`)).opportunity);},[request,selected]);
 useEffect(()=>{let active=true;request("/api/hq/foreclosure").then(x=>{if(active)setSummary(x);}).catch(e=>setError(e.message));if(selected)request(`/api/hq/foreclosure?id=${encodeURIComponent(selected)}`).then(x=>{if(active)setDetail(x.opportunity);}).catch(e=>setError(e.message));return()=>{active=false;};},[selected,request]);
 async function act(payload:Record<string,unknown>){setBusy(true);setError("");setNotice("");try{const result=await request("/api/hq/foreclosure",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({key:crypto.randomUUID(),...(selected?{pipelineId:selected}:{}),...payload})});setNotice("Saved.");if(result.pipelineId && result.pipelineId!==selected)setSelected(result.pipelineId);else await reload();}catch(e){setError(e instanceof Error?e.message:"Unable to save");}finally{setBusy(false);}}
 async function send(touchId:string){setBusy(true);setError("");try{await request("/api/hq/foreclosure/send",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({touchId})});setNotice("Delivery recorded.");await reload();}catch(e){setError(e instanceof Error?e.message:"Delivery failed");}finally{setBusy(false);}}
 function openOpportunity(id: string, scrollToDetail = false) {
  setSelected(id);
  if (scrollToDetail || window.matchMedia("(max-width: 900px)").matches) {
   document.getElementById("foreclosure-opportunity")?.focus();
  }
 }
 const detail = loadedDetail?.id === selected ? loadedDetail : null;
 const action = detail ? nextAction(detail) : null;
 const formProps={busy};
 const rows=summary?.opportunities.filter(p=>`${p.propertyAddress} ${p.ownerName} ${p.stage}`.toLowerCase().includes(filter.toLowerCase()))||[];
 return <main className="fc-shell">
  <style>{`
.fc-shell{--fc-border:#334155;background:#0c1423;color:#e2e8f0;min-height:100vh;padding:32px max(20px,calc((100vw - 1480px)/2));font-size:16px;line-height:1.5}.fc-shell *{box-sizing:border-box}.fc-shell a{color:#67e8f9}.fc-shell h1{font-size:2rem;font-weight:650;margin:12px 0 4px}.fc-shell h2{font-size:1.2rem;font-weight:600;margin:0 0 16px}.fc-shell p{margin:6px 0 16px}.fc-muted{color:#aebcd0}.fc-top{display:flex;justify-content:space-between;align-items:start;gap:20px;flex-wrap:wrap}.fc-metrics{display:flex;gap:16px;flex-wrap:wrap;margin:24px 0}.fc-metrics>div{border:1px solid var(--fc-border);border-radius:12px;padding:16px 24px;flex:1;min-width:170px}.fc-metrics strong{display:block;font-size:1.6rem}.fc-layout>*{min-width:0}.fc-layout{display:grid;grid-template-columns:340px minmax(0,1fr);gap:24px}.fc-card{border:1px solid var(--fc-border);background:#111e31;border-radius:14px;padding:22px;margin-bottom:20px}.fc-list{display:flex;flex-direction:column;gap:10px;max-height:70vh;overflow:auto;margin-top:16px}.fc-list button{text-align:left;background:#15243a;border:1px solid var(--fc-border);padding:14px;color:inherit;border-radius:10px}.fc-list button[aria-pressed=true]{border-color:#22d3ee;background:#123345}.fc-list strong,.fc-list span{display:block}.fc-list span{font-size:.9rem;color:#b9c7d8}.fc-shell button{cursor:pointer}.fc-shell button:disabled{opacity:.45;cursor:not-allowed}.fc-actions{display:flex;gap:10px;flex-wrap:wrap;margin:12px 0}.fc-actions button,.fc-form button,.fc-primary{background:#155e75;color:#ecfeff;padding:9px 16px;border:1px solid #0e7490;border-radius:8px;font-size:1rem}.fc-form{border-top:1px solid var(--fc-border);padding:14px 0}.fc-form summary{cursor:pointer;font-weight:550}.fc-grid{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin:18px 0}.fc-wide{grid-column:1/-1}.fc-field{display:flex;flex-direction:column;gap:6px;font-size:.9rem}.fc-shell input,.fc-shell select,.fc-shell textarea{background:#0c1728;border:1px solid #53657d;color:#f1f5f9;border-radius:7px;padding:10px;font:inherit;width:100%;min-width:0}.fc-shell input:focus,.fc-shell select:focus,.fc-shell textarea:focus{outline:2px solid #22d3ee;outline-offset:2px}.fc-touch,.fc-task{border-top:1px solid var(--fc-border);padding:16px 0;overflow-wrap:anywhere}.fc-touch pre,.fc-evidence{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit;max-height:360px;overflow:auto}.fc-pill{display:inline-block;background:#233951;border-radius:30px;padding:3px 10px;font-size:.85rem;margin-right:8px}.fc-error{background:#4c1726;border:1px solid #fb7185;padding:14px;border-radius:8px;margin:16px 0}.fc-success{padding:10px;color:#6ee7b7}.fc-tabs{display:flex;gap:12px;flex-wrap:wrap;margin:18px 0}.fc-table{width:100%;border-collapse:collapse;font-size:.9rem}.fc-table th,.fc-table td{text-align:left;padding:10px 8px;border-bottom:1px solid var(--fc-border)}.fc-overflow{overflow-x:auto}.fc-empty{padding:45px 20px;text-align:center;color:#aebcd0}
.fc-due { border-color: #27667a; }
.fc-due ul { margin: 0; padding: 0; list-style: none; }
.fc-due .fc-task, .fc-due-action, .fc-next {
 display: flex;
 align-items: center;
 justify-content: space-between;
 flex-wrap: wrap;
 gap: 12px;
}
.fc-due .fc-task p, .fc-next p { margin: 0; }
.fc-due .fc-task:last-child { padding-bottom: 0; }
.fc-secondary > summary { font-size: 1.1rem; font-weight: 650; cursor: pointer; }
.fc-secondary > div { margin-top: 16px; }
.fc-next {
 background: #15374a;
 border: 1px solid #2d697c;
 border-radius: 10px;
 margin: 16px 0;
 padding: 14px;
}
.fc-next h3 { font-weight: 650; margin: 0 0 6px; }
.fc-next a { text-decoration: underline; text-underline-offset: 4px; }
.fc-shell :is(a, button, summary):focus-visible { outline: 2px solid #67e8f9; outline-offset: 4px; }
.fc-layout [id] { scroll-margin-top: 16px; }
@media(max-width:900px){.fc-layout{grid-template-columns:minmax(0,1fr)}.fc-list{max-height:320px}.fc-grid{grid-template-columns:1fr}.fc-shell{padding:20px 14px}.fc-card{padding:16px}}
`}</style>
  <div className="fc-top"><div><Link href="/hq">Tolley HQ</Link><h1>Foreclosure workspace</h1><p className="fc-muted">Review notices, manage deadlines, and approve outreach.</p></div><nav aria-label="HQ housing" className="fc-tabs"><Link href="/hq/housing-workspaces">Buyer workspaces</Link><Link href="/hq/housing-intelligence">Housing intelligence</Link><Link href="/leads/tools/mls">Property research</Link></nav></div>
  {error&&<div role="alert" className="fc-error">{error}</div>}{notice&&<div role="status" className="fc-success">{notice}</div>}
  <div className="fc-metrics"><div><span>Opportunities</span><strong>{summary?.funnel.reduce((n,x)=>n+x._count._all,0)??"—"}</strong></div><div><span>Collected revenue</span><strong>{summary?money(summary.revenueCents):"—"}</strong></div><div><span>Overdue or due in 7 days</span><strong>{summary?.due.length??"—"}</strong></div><div><span>SMS delivery</span><strong style={{fontSize:"1.15rem"}}>{summary?.liveSms?"Owner approved sends":"Not enabled"}</strong></div></div>
  <section className="fc-card fc-due" aria-labelledby="foreclosure-due">
   <h2 id="foreclosure-due">Due now and upcoming</h2>
   {summary ? summary.due.length ? (
    <ul>{summary.due.map(task => (
     <li key={task.id} className="fc-task">
      <div><strong>{task.label}</strong><p className="fc-muted">{task.pipeline.propertyAddress || "Address pending"}</p></div>
      <div className="fc-due-action">
       <span className="fc-pill">{task.dueAt && new Date(task.dueAt).getTime() < openedAt ? "Overdue" : "Due"} {date(task.dueAt)}</span>
       <button type="button" className="fc-primary" onClick={() => openOpportunity(task.pipelineId, true)}>Open opportunity</button>
      </div>
     </li>
    ))}</ul>
   ) : <p className="fc-muted">No confirmed tasks are overdue or due in the next 7 days.</p> : <p className="fc-muted">Loading deadlines…</p>}
  </section>
  <div className="fc-layout"><aside>

   <Card title="Opportunities"><input aria-label="Search opportunities" placeholder="Search address, owner, stage" value={filter} onChange={e=>setFilter(e.target.value)}/><div className="fc-list">{rows.map(p=><button key={p.id} aria-pressed={p.id===selected} onClick={()=>openOpportunity(p.id)}><strong>{p.propertyAddress||"Address not stated"}</strong><span>{p.ownerName||"Contact not verified"}</span><span>{label(p.stage)} · Sale {date(p.saleDate,true)}</span><span>Priority {p.priorityScore}</span></button>)}{!rows.length&&<p className="fc-empty">{filter ? "No opportunities match the search." : summary ? "Import a notice to start." : "Loading opportunities…"}</p>}</div></Card>
   <SecondaryCard title="Import a notice or seller lead"><Form {...formProps} title="Import existing seller lead" button="Import seller drafts" submit={async f=>act({pipelineId:undefined,action:"import_growth",growthLeadId:str(f,"growthLeadId")})}><Select name="growthLeadId" title="Seller lead" options={summary?.sellerLeads.map(p=>p.id)||[]} labels={Object.fromEntries(summary?.sellerLeads.map(p=>[p.id,`${p.address||p.name} · ${label(p.stage)}`])||[])}/></Form><Form {...formProps} title="Paste published notice" button="Import notice" submit={async f=>act({pipelineId:undefined,action:"intake",source:"manual",sourceUrl:str(f,"sourceUrl"),state:str(f,"state"),county:str(f,"county"),rawText:str(f,"rawText")})}><Field name="sourceUrl" title="Published source URL" type="url"/><Select name="state" title="State" options={["MO","KS"]}/><Select name="county" title="County" options={["Jackson","Clay","Platte","Johnson","Wyandotte"]}/><Area name="rawText" title="Full notice text" placeholder="Paste the original published text. Missing details remain unknown."/></Form><Form {...formProps} title="Link an existing scanner signal" button="Link signal" submit={async f=>act({pipelineId:undefined,action:"signal",sourceType:str(f,"sourceKey").split(":")[0],sourceId:str(f,"sourceKey").split(":")[1],business:str(f,"business")})}><Select name="sourceKey" title="Scanner result" options={summary?.signals.map(s=>s.key)||[]} labels={Object.fromEntries(summary?.signals.map(s=>[s.key,s.label])||[])}/><Select name="business" title="Business" options={["your_kc_homes","estate_sales","cleanouts"]}/></Form></SecondaryCard>
  </aside><div id="foreclosure-opportunity" tabIndex={-1}>{!detail?<Card title={selected?"Loading opportunity…":"Your next step"}><p className="fc-empty">Select an opportunity or import a published notice. Every action stays linked to its source and history.</p></Card>:<div key={detail.id}>
   <Card title={detail.propertyAddress||"Property awaiting verification"} id="foreclosure-verify"><span className="fc-pill">{label(detail.stage)}</span><span className="fc-pill">{label(detail.business)}</span><p className="fc-muted">Sale {date(detail.saleDate,true)} · {detail.ownerName||"Living contact not verified"}</p>
    {action && <div className="fc-next"><div><h3>Next action</h3><p>{action.text}</p></div><a href={action.href} onClick={() => {
       const target = document.getElementById(action.href.slice(1));
       if (target instanceof HTMLDetailsElement) target.open = true;
      }}>{action.label}</a></div>}
    <Form {...formProps} id="foreclosure-verify-form" title="Verify property and living contact" button="Save verification" submit={async f=>act({action:"enrich",ownerName:str(f,"ownerName"),propertyAddress:str(f,"propertyAddress"),mailingAddress:str(f,"mailingAddress")||null,parcelKey:str(f,"parcelKey"),sourceUrl:str(f,"sourceUrl"),livingContactVerified:true,business:str(f,"business")})}><Field name="ownerName" title="Verified living contact" value={detail.ownerName||""}/><Field name="propertyAddress" title="Verified property address" value={detail.propertyAddress||""}/><Field name="mailingAddress" title="Mailing address" required={false} value={detail.mailingAddress||""}/><Field name="parcelKey" title="Parcel key (state:county:parcel)" value={detail.parcelKey||""} placeholder="MO:Jackson:parcel-number"/><Field name="sourceUrl" title="Assessor / recorder evidence URL" type="url"/><Select name="business" title="Business" value={detail.business} options={["your_kc_homes","estate_sales","cleanouts"]}/><label className="fc-wide"><input type="checkbox" required style={{width:"auto",marginRight:8}}/>I verified the property match and a living contact.</label></Form>
    <div className="fc-actions"><button disabled={busy||!detail.verifiedAt||!!detail.leadId} onClick={()=>act({action:"promote"})}>{detail.leadId?"Linked to CRM":"Add verified contact to CRM"}</button></div>

   </Card>
   <Card title="Contact permission" id="foreclosure-permissions">
    <div className="fc-overflow"><table className="fc-table"><thead><tr><th>Phone</th><th>Recorded checks and imported lists</th><th>Scrubbed</th><th>Consent</th></tr></thead><tbody>{detail.phones.map(p=><tr key={p.e164}><td>{p.e164}</td><td>{[p.federalDnc,p.stateDnc,p.litigator].some(x=>x===true)?"Flagged":[p.federalDnc,p.stateDnc,p.litigator].every(x=>x===false)?"Clear evidence recorded":"Unknown"}{Object.entries(p.registry||{}).map(([name,r])=><div key={name}>{name}: {r.listed?"Listed":r.fresh?"No match in covered list":"Stale — unknown"} · {date(r.asOf)}</div>)}</td><td>{date(p.scrubbedAt)}</td><td>{p.consentSms?"SMS ":""}{p.consentCall?"Calls":""}{!p.consentSms&&!p.consentCall?"Not recorded":""}</td></tr>)}</tbody></table></div>
    <Form {...formProps} title="Add candidate phone" button="Save as unverified" submit={async f=>act({action:"phone",phone:str(f,"phone")})}><Field name="phone" title="Phone" type="tel"/></Form>
    <Form {...formProps} title="Record registry scrub evidence" button="Save scrub evidence" submit={async f=>act({action:"scrub",phone:str(f,"phone"),federalDnc:str(f,"federalDnc")==="true",stateDnc:str(f,"stateDnc")==="true",litigator:str(f,"litigator")==="true",scrubbedAt:iso(f,"scrubbedAt"),registryAsOf:iso(f,"registryAsOf"),scrubSource:str(f,"scrubSource"),scrubProof:str(f,"scrubProof")})}><Select name="phone" title="Phone" options={detail.phones.map(p=>p.e164)}/><Select name="federalDnc" title="Listed on federal DNC?" options={["true","false"]}/><Select name="stateDnc" title="Listed on applicable state DNC?" options={["true","false"]}/><Select name="litigator" title="Litigator flag?" options={["true","false"]}/><Field name="scrubbedAt" title="Scrub performed at" type="datetime-local"/><Field name="registryAsOf" title="Registry data as of" type="datetime-local"/><Field name="scrubSource" title="Provider / list source"/><Field name="scrubProof" title="Proof reference"/></Form>
    <Form {...formProps} title="Record phone consent" button="Save consent" submit={async f=>act({action:"consent",phone:str(f,"phone"),sms:str(f,"sms")==="true",call:str(f,"call")==="true",proof:str(f,"proof"),at:iso(f,"at")})}><Select name="phone" title="Phone" options={detail.phones.map(p=>p.e164)}/><Select name="sms" title="SMS consent" options={["true","false"]}/><Select name="call" title="Call consent" options={["true","false"]}/><Field name="at" title="Consent received at" type="datetime-local"/><Field name="proof" title="Consent evidence"/></Form>
    <Form {...formProps} title="Email permission or unsubscribe" button="Save email permission" submit={async f=>act({action:"email_permission",email:str(f,"email"),consent:str(f,"consent")==="true",unsubscribed:str(f,"unsubscribed")==="true",proof:str(f,"proof")})}><Field name="email" title="Email" type="email"/><Select name="consent" title="Documented consent?" options={["true","false"]}/><Select name="unsubscribed" title="Unsubscribed?" options={["true","false"]}/><Field name="proof" title="Evidence"/></Form>
    <Form {...formProps} title="Skip-trace request" button="Request approval" submit={async f=>act({action:"trace_request",vendor:str(f,"vendor"),count:Number(str(f,"count")),maxCostCents:Math.round(Number(str(f,"budget"))*100)})}><Field name="vendor" title="Vendor"/><Field name="count" title="Records (maximum 5)" type="number" value={1}/><Field name="budget" title="Maximum cost in dollars" type="number" value={0}/></Form>
    {detail.traces.map(t=><div className="fc-task" key={t.id}><p>{t.vendor} · {t.count} records · Budget {money(t.maxCostCents)} · {t.status}</p>{t.status==="requested"&&<button className="fc-primary" disabled={busy} onClick={()=>act({action:"trace_approve",traceId:t.id})}>Approve this budget</button>}{t.status==="approved"&&<Form {...formProps} title="Import vendor results" button="Save unverified results" submit={async f=>act({action:"trace_import",traceId:t.id,actualCostCents:Math.round(Number(str(f,"cost"))*100),vendorRef:str(f,"vendorRef"),phones:str(f,"phones").split(/[\n,]+/).map(s=>s.trim()).filter(Boolean)})}><Field name="cost" title="Actual cost in dollars" type="number"/><Field name="vendorRef" title="Vendor receipt / batch reference"/><Area name="phones" title="Candidate phones, one per line"/></Form>}</div>)}
   </Card>
   <Card title="Review messages" id="foreclosure-messages">
    <Form {...formProps} title="Draft a message" button="Save draft" submit={async f=>act({action:"draft",channel:str(f,"channel"),recipient:str(f,"recipient"),subject:str(f,"subject")||null,body:str(f,"body")})}><Select name="channel" title="Channel" options={["mail","sms","call","email","newsletter","social_post"]}/><Field name="recipient" title="Exact recipient / destination"/><Field name="subject" title="Subject" required={false}/><Area name="body" title="Message"/></Form>
    {!detail.touches.length&&<p className="fc-muted">No messages drafted.</p>}{detail.touches.map(t=><div key={t.id} className="fc-touch"><span className="fc-pill">{t.channel}</span><span className="fc-pill">{label(t.status)}</span><p>{t.recipient}{t.subject&&<> · {t.subject}</>}</p><pre>{t.body}</pre>{t.failure&&<p role="alert">{t.failure}</p>}<div className="fc-actions">{t.status==="draft"&&<button disabled={busy} onClick={()=>act({action:"approve_touch",touchId:t.id})}>Approve exact message</button>}{["draft","approved"].includes(t.status)&&<button disabled={busy} onClick={()=>act({action:"discard_touch",touchId:t.id})}>Discard</button>}{t.status==="approved"&&t.channel==="call"&&<button disabled={busy||!summary?.liveCalls} onClick={async()=>{setBusy(true);setError("");try{const r=await request("/api/hq/foreclosure/call",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({touchId:t.id})});setNotice(r.message);await reload();}catch(e){setError(e instanceof Error?e.message:"Call failed");}finally{setBusy(false);}}}>Connect approved call</button>}{t.status==="approved"&&t.channel==="sms"&&<button disabled={busy||!summary?.liveSms} onClick={()=>send(t.id)}>Send approved SMS</button>}</div>
    {["draft","approved"].includes(t.status)&&<Form {...formProps} title="Edit message (clears approval)" button="Save new draft" submit={async f=>act({action:"edit_touch",touchId:t.id,recipient:str(f,"recipient"),subject:str(f,"subject")||null,body:str(f,"body")})}><Field name="recipient" title="Recipient" value={t.recipient}/><Field name="subject" title="Subject" value={t.subject||""} required={false}/><Area name="body" title="Message" value={t.body}/></Form>}
    {t.status==="approved"&&t.channel!=="sms"&&<Form {...formProps} title="Record completed delivery" button="Record delivery" submit={async f=>act({action:"record_delivery",touchId:t.id,evidence:str(f,"evidence")})}><Field name="evidence" title="Delivery receipt or completed-call reference"/></Form>}
    </div>)}
   </Card>
   <Card title="Appointment, contract and deadlines" id="foreclosure-deadlines">
    <Form {...formProps} title="Record appointment" button="Save appointment" submit={async f=>act({action:"appointment",at:iso(f,"at"),kind:str(f,"kind")})}><Field name="at" title="Appointment time" type="datetime-local"/><Select name="kind" title="Type" options={["listing_consult","estate_walkthrough","cleanout_quote"]}/></Form>
    <Form {...formProps} title="Record contract" button="Save contract" submit={async f=>act({action:"contract",kind:str(f,"kind"),version:str(f,"version"),documentRef:str(f,"documentRef"),...(str(f,"signedAt")?{signedAt:iso(f,"signedAt")}:{})})}><Field name="kind" title="Contract type"/><Field name="version" title="Version"/><Field name="documentRef" title="Document or e-signature reference"/><Field name="signedAt" title="Signed at (leave empty if unsigned)" type="datetime-local" required={false}/></Form>
    <details className="fc-form"><summary>Read contract dates from a document</summary><form onSubmit={async e=>{e.preventDefault();setBusy(true);setError("");try{const f=new FormData(e.currentTarget);f.set("pipelineId",detail.id);const r=await request("/api/hq/foreclosure/document",{method:"POST",body:f});setNotice(r.message);await reload();}catch(e){setError(e instanceof Error?e.message:"Document read failed");}finally{setBusy(false);}}}><div className="fc-grid"><Select name="documentRef" title="Recorded contract reference" options={detail.contracts.map(c=>c.documentRef)}/><label className="fc-field">Searchable PDF or text (under 3 MB)<input name="file" type="file" accept=".pdf,.txt" required/></label></div><p>Only explicit absolute dates become proposals. Confirm each deadline. Scans require OCR first; this does not sign or send a contract.</p><button disabled={busy||!detail.contracts.length}>Propose document deadlines</button></form></details>
    {detail.contracts.map(c=><p key={c.id}>{c.kind} · {c.signedAt?`Signed ${date(c.signedAt)}`:"Unsigned"} · {c.documentRef}</p>)}
    <Form {...formProps} title="Propose deadline or checklist item" button="Save proposed task" submit={async f=>act({action:"checklist",label:str(f,"label"),dueAt:str(f,"dueAt")?iso(f,"dueAt"):null})}><Field name="label" title="Task"/><Field name="dueAt" title="Deadline" type="datetime-local" required={false}/></Form>
    {detail.tasks.map(t=><div key={t.id} className="fc-task"><strong>{t.label}</strong><p>{date(t.dueAt)} · {t.status}</p>{t.status!=="completed"&&<Form {...formProps} title="Edit task or deadline" button="Save proposed task" submit={async f=>act({action:"edit_task",taskId:t.id,label:str(f,"label"),dueAt:str(f,"dueAt")?iso(f,"dueAt"):null})}><Field name="label" title="Task" value={t.label}/><Field name="dueAt" title="Deadline" type="datetime-local" required={false}/></Form>}<div className="fc-actions">{t.status==="proposed"&&<button disabled={busy} onClick={()=>act({action:"confirm_task",taskId:t.id})}>Confirm task</button>}{t.status==="confirmed"&&<button disabled={busy} onClick={()=>act({action:"complete_task",taskId:t.id})}>Mark completed</button>}</div></div>)}
   </Card>
   <Card title="Close and revenue" id="foreclosure-close">
    <Form {...formProps} title="Record collected revenue" button="Record receipt" submit={async f=>act({action:"receipt",receiptRef:str(f,"receiptRef"),amountCents:Math.round(Number(str(f,"amount"))*100),collectedAt:iso(f,"collectedAt")})}><Field name="receiptRef" title="Unique receipt reference"/><Field name="amount" title="Collected amount in dollars" type="number"/><Field name="collectedAt" title="Collected at" type="datetime-local"/></Form>
    {detail.receipts.map(r=><p key={r.id}>{r.receiptRef} · {money(r.amountCents)}</p>)}
    <Form {...formProps} title="Close opportunity" button="Record close" submit={async f=>act({action:"close",outcome:str(f,"outcome"),...(str(f,"reason")?{reason:str(f,"reason")}:{})})}><Select name="outcome" title="Outcome" options={["closed_won","closed_lost"]}/><Field name="reason" title="Lost reason or explanation of no collected revenue" required={false}/></Form>
    <Form {...formProps} title="Record a reply, dismiss, or stop contact" button="Update opportunity" submit={async f=>act({action:str(f,"action"),reason:str(f,"reason")})}><Select name="action" title="Action" options={["replied","dismiss","do_not_contact"]}/><Field name="reason" title="Reason / evidence"/></Form>
   </Card>
   <SecondaryCard title="Source evidence and activity history">
    {detail.notices.map(n=><details className="fc-form" key={n.id}><summary>Source notice · {label(n.status)}</summary><a href={n.sourceUrl} target="_blank" rel="noreferrer">Open published source</a><pre className="fc-evidence">{JSON.stringify(n.fields,null,2)}</pre><pre className="fc-evidence">{n.rawText}</pre>{n.revisions.length>1&&n.revisions.map(r=><details key={r.id}><summary>Publication captured {date(r.createdAt)}</summary><pre className="fc-evidence">{r.rawText}</pre></details>)}</details>)}
{detail.events.map(e=><details className="fc-form" key={e.id}><summary>{label(e.kind)} · {date(e.createdAt)}</summary><p className="fc-muted">{e.actor}</p><pre className="fc-evidence">{JSON.stringify(e.evidence,null,2)}</pre>{e.kind==="notice_extraction_proposed"&&<button className="fc-primary" disabled={busy} onClick={()=>act({action:"accept_extraction",eventId:e.id})}>Confirm extracted fields</button>}</details>)}</SecondaryCard>
  </div>}</div></div>
 <SecondaryCard title="Automation, registry imports and exports">
  <AutomationPanel onChanged={reload}/>
  <div className="fc-tabs"><a href="/api/hq/foreclosure/export">Download sheet CSV</a><button className="fc-primary" disabled={busy} onClick={async()=>{setBusy(true);setError("");try{await request("/api/hq/foreclosure/export",{method:"POST"});setNotice("Google Sheet updated.");}catch(e){setError(e instanceof Error?e.message:"Sync failed");}finally{setBusy(false);}}}>Sync Google Sheet</button></div>
 </SecondaryCard>
 </main>;
}
