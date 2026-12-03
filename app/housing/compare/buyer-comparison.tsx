"use client";
import { RouteEstimate } from "./route-estimate";
import Link from "next/link";
import { useState, useEffect } from "react";
import { AskJaredForm } from "@/components/housing/ask-jared-form";
import { HM_CONTACT_PHONE } from "@/lib/homes";
import { buyerHomeId, costFields, estimateInputs, defaultRoute, extraCosts, travelModes, type RoutePreferences, type BuyerSettings, type CostKey } from "@/lib/buyer-workspace";
import { calculateMortgage } from "@/lib/mortgage-calculator";
import { PROPERTY_NOTICE, type propertyView } from "@/lib/property-public";

type Home = ReturnType<typeof propertyView>;
const money = (amount:number) => amount.toLocaleString("en-US",{style:"currency",currency:"USD",maximumFractionDigits:0});
const field = "mt-1 w-full rounded-lg border border-slate-400 bg-white p-2 text-slate-950";
function HomeCard({home, comparisonIds, destinations, route, routing, update, remove}:{home:BuyerSettings["homes"][number];comparisonIds:string[];destinations:string[];route:RoutePreferences;routing:boolean;update:(key:CostKey,value:number|undefined)=>void;remove:()=>void}) {
  const [facts,setFacts]=useState<Home|null>();
  const [inquiry,setInquiry]=useState(false);
  useEffect(()=>{
    const abort=new AbortController();
    async function refresh() {
      try {
        const res=await fetch("/api/housing/compare-home?mlsId="+encodeURIComponent(home.mlsId),{signal:abort.signal,cache:"no-store"});
        const body=res.ok ? await res.json() : null;
        if (!abort.signal.aborted) setFacts(body?.home ?? null);
      } catch { if (!abort.signal.aborted) setFacts(null); }
    }
    void refresh();
    const timer=setInterval(refresh,60000);
    return ()=>{abort.abort();clearInterval(timer);};
  },[home.mlsId]);
  const inputs=facts ? estimateInputs(facts.price,home.costs) : null;
  const estimate=inputs && inputs.price>=10000 && inputs.price<=5000000 ? calculateMortgage(inputs) : null;
  const extraTotal=extraCosts.reduce((sum,key)=>sum+(home.costs[key] ?? 0),0);
  const missingCosts=extraCosts.filter(key=>home.costs[key]===undefined);
  const address=facts ? [facts.address,facts.city,facts.state,facts.zip].join(", ") : "";
  return <article className="housing-panel space-y-4 p-5">
    <div className="flex items-start justify-between gap-2"><h2 className="text-xl font-semibold">{facts?.address || home.mlsId}</h2><button type="button" className="underline" onClick={remove} aria-label={"Remove "+home.mlsId}>Remove</button></div>
    {facts && inputs ? <>
      <p>{facts.city}, {facts.state} {facts.zip} · {facts.status}</p>
      <p className="text-lg"><strong>{money(facts.price)}</strong> list price · {facts.mlsId}</p>
      <p>{facts.beds ?? "Unknown"} beds · {facts.baths ?? "Unknown"} baths · {facts.sqft?.toLocaleString() ?? "Unknown"} sq ft</p>
      <p className="text-sm">{facts.attribution}<br/>{facts.source} · Checked {new Date(facts.checkedAt).toLocaleString()}</p>
      <Link className="underline" href={"/housing/property/"+home.mlsId}>Listing details</Link>
      <h3 className="pt-2 text-lg font-semibold">Estimated monthly cost</h3>
      {estimate ? <><strong className="text-3xl">{money(estimate.monthly)}</strong>
        <p>Principal and interest {money(estimate.pi)} · taxes {money(estimate.taxes)} · insurance {money(estimate.insurance)} · HOA {money(inputs.hoa)} · PMI {money(estimate.mi)}</p>
        <p>Monthly cost including entered expenses <strong>{money(estimate.monthly+extraTotal)}</strong>. {missingCosts.length>0 && "Still unknown: "+missingCosts.join(", ")+"."}</p>
        <p>Estimated cash to close {money(estimate.cashToClose)}</p></> : <p>Enter a purchase price between $10,000 and $5 million to estimate payments.</p>}
      <details><summary className="cursor-pointer underline">Edit cost assumptions</summary>
        <p className="my-2 text-sm">30-year conventional financing. Rates and costs are planning assumptions. Clear an edit to restore its starting value.</p>
        <div className="grid grid-cols-2 gap-3">{costFields.map(([key,label,min,max])=><label key={key}>{label}
          <input className={field} type="number" min={min} max={max} step="any" placeholder={inputs[key]===undefined?"Unknown":String(inputs[key])} value={home.costs[key] ?? ""} onChange={e=>update(key,e.target.value===""?undefined:e.target.valueAsNumber)}/>
          <small>{home.costs[key]!==undefined?"Your estimate":key==="price"?"MLS list price":inputs[key]===undefined?"Unknown":"Planning assumption"}</small></label>)}</div>
        <Link href="/agent/calculator" className="mt-3 inline-block underline">Explore additional loan options</Link>
      </details>
      {destinations.map(d=><RouteEstimate key={JSON.stringify([d,route,address])} mlsId={home.mlsId} address={address} destination={d} route={route} enabled={routing}/>)}
      <button className="underline" onClick={()=>setInquiry(!inquiry)}>{inquiry?"Close inquiry":"Ask Jared about this home"}</button>
      {inquiry && <AskJaredForm initialNotes={[`I’d like to ask about MLS ${home.mlsId}.`,comparisonIds.length>1?`I’m comparing ${comparisonIds.join(", ")}.`:"",estimate?`My estimated monthly housing payment for this home is ${money(estimate.monthly)}.`:""].filter(Boolean).join(" ")} property={{address,mlsId:home.mlsId,zip:facts.zip}}/>}
      <details className="text-sm"><summary>MLS display information</summary><p>{facts.displayNotice}</p><p>{PROPERTY_NOTICE}</p></details>
    </> : <p role="status">{facts===undefined?"Checking listing availability…":"Current listing facts are unavailable."}</p>}
  </article>;
}
export function BuyerComparison({initial,verified,signedIn,routing,revision:initialRevision}:{initial:BuyerSettings;verified:boolean;signedIn:boolean;routing:boolean;revision:number}) {
  const [settings,setSettings]=useState(initial);
  const [id,setId]=useState("");
  const [destination,setDestination]=useState("");
  const [accepted,setAccepted]=useState(false);
  const [revision,setRevision]=useState(initialRevision);
  const [message,setMessage]=useState("");
  const [saving,setSaving]=useState(false);
  const route=settings.route ?? defaultRoute;
  function setRoute(change:Partial<RoutePreferences>) {
    setSettings({...settings,route:{...route,...change}});setMessage("");
  }
  async function deleteSaved() {
    if (!window.confirm("Delete this saved comparison and remove Jared’s access to it?")) return;
    setSaving(true);
    try {
      const res=await fetch("/api/housing/workspace",{method:"DELETE",headers:{"Content-Type":"application/json"},body:JSON.stringify({revision})});
      const data=await res.json();
      if (res.ok) {setRevision(0);setAccepted(false);setSettings({homes:[],destinations:[]});setMessage("Shared comparison deleted.");}
      else setMessage(data.error || "Unable to delete your comparison.");
    } catch {setMessage("Unable to delete. Please try again.");} finally {setSaving(false);}
  }
  async function save() {
    setSaving(true);
    try {
      const res=await fetch("/api/housing/workspace",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({acceptedSharing:accepted,revision,settings})});
      const data=await res.json();
      if (res.ok) {setRevision(data.revision);setMessage("Comparison saved and shared with Jared.");}
      else setMessage(data.error || "Unable to save your comparison.");
    } catch {setMessage("Unable to save. Please try again.");} finally {setSaving(false);}
  }
  return <fieldset disabled={saving} className="min-w-0 space-y-5">
    <form className="housing-panel flex flex-wrap items-end gap-3 p-4" onSubmit={e=>{
      e.preventDefault();const mlsId=id.trim();
      if (!buyerHomeId.safeParse(mlsId).success || settings.homes.some(h=>h.mlsId===mlsId) || settings.homes.length>=3) {setMessage("Enter a different HMS listing number. You can compare up to three.");return;}
      setSettings({...settings,homes:[...settings.homes,{mlsId,costs:{}}]});setId("");setMessage("");
    }}><label>MLS number<input className={field} maxLength={53} value={id} onChange={e=>setId(e.target.value)} placeholder="HMS…" required/></label>
      <button className="housing-primary" disabled={settings.homes.length>=3}>Add home</button><Link className="underline" href="/housing/search" target="_blank" rel="noreferrer">Find a listing in a new tab</Link></form>
    <section className="housing-panel p-4"><h2 className="text-xl font-semibold">Your destinations</h2>
      <p className="my-2">Choose up to four places. Open Google Maps to check current routes and travel times.</p>
      <form className="flex flex-wrap items-end gap-3" onSubmit={e=>{
        e.preventDefault();const d=destination.trim();if (!d || settings.destinations.includes(d)||settings.destinations.length>=4) return;
        setSettings({...settings,destinations:[...settings.destinations,d]});setDestination("");setMessage("");
      }}><label>Place or street address<input className={field} maxLength={160} value={destination} onChange={e=>setDestination(e.target.value)} required/></label><button className="underline" disabled={settings.destinations.length>=4}>Add destination</button></form>
      <div className="my-4 grid gap-3 sm:grid-cols-4">
        <label>Travel mode<select className={field} value={route.mode} onChange={e=>setRoute({mode:e.target.value as RoutePreferences["mode"]})}>{travelModes.map(m=><option key={m}>{m}</option>)}</select></label>
        <label>Direction<select className={field} value={route.direction} onChange={e=>setRoute({direction:e.target.value as RoutePreferences["direction"]})}><option value="outbound">From the home</option><option value="return">To the home</option></select></label>
        <label>Timing<select className={field} value={route.timing} onChange={e=>setRoute({timing:e.target.value as RoutePreferences["timing"]})}><option value="leave">Depart at</option><option value="arrive">Arrive by</option></select></label>
        <label>Preferred time (your time zone)<input className={field} type="time" value={route.time ?? ""} onChange={e=>setRoute({time:e.target.value||undefined})}/></label>
      </div>{route.time && <p>Set your preferred {route.timing==="leave"?"departure":"arrival"} time of {route.time} in Maps after opening a route.</p>}
      <ul>{settings.destinations.map(d=><li className="mt-2" key={d}>{d} <button className="underline" aria-label={"Remove "+d} onClick={()=>{setSettings({...settings,destinations:settings.destinations.filter(x=>x!==d)});setMessage("");}}>Remove</button></li>)}</ul>
    </section>
    <div className="grid gap-4 lg:grid-cols-3">{settings.homes.map(h=><HomeCard key={h.mlsId} home={h} comparisonIds={settings.homes.map(h=>h.mlsId)} route={route} routing={routing} destinations={settings.destinations} remove={()=>{setSettings({...settings,homes:settings.homes.filter(x=>x!==h)});setMessage("");}} update={(key,value)=>{
      setMessage("");setSettings({...settings,homes:settings.homes.map(x=>x===h?{...x,costs:{...x.costs,[key]:value}}:x)});
    }}/>)}</div>
    <section className="housing-panel space-y-3 p-5"><h2 className="text-xl font-semibold">Save this comparison</h2>
      {verified ? <><label className="block"><input type="checkbox" checked={accepted} onChange={e=>setAccepted(e.target.checked)}/> I agree to share my selected homes, cost estimates, destinations and travel preferences with Jared when I save.</label>
      <button className="housing-primary" disabled={!accepted || saving} onClick={save}>{saving?"Saving…":"Save and share with Jared"}</button>{revision>0 && <button type="button" className="ml-4 underline" onClick={deleteSaved}>Delete shared comparison</button>}</> :
      signedIn ? <p>A verified account with housing access is required to save. Contact Jared for account help.</p> : <Link className="underline" href={"/login?callbackUrl="+encodeURIComponent("/housing/compare?"+new URLSearchParams(settings.homes.map(h=>["mlsId",h.mlsId])).toString())}>Sign in with a verified account to save</Link>}
      <p><a className="underline" href={"tel:"+HM_CONTACT_PHONE.replace(/\D/g,"")}>Call Jared · {HM_CONTACT_PHONE}</a></p>
    </section><p role="status">{message}</p>
  </fieldset>;
}
