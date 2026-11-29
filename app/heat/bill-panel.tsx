"use client";
import { useEffect, useRef, useState } from "react";
import type { BillsView, GasBill } from "@/lib/heat/bills";

const money = (v: number) => new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",maximumFractionDigits:0}).format(v);
const monthName = (s: string) => new Date(`${s}-15T12:00:00Z`).toLocaleDateString("en-US",{month:"long",year:"numeric",timeZone:"UTC"});
const dateName = (s: string) => new Date(`${s}T12:00:00Z`).toLocaleDateString("en-US",{month:"short",day:"numeric",timeZone:"UTC"});

export function BillPanel() {
  const [data,setData] = useState<BillsView | null>(null);
  const [error,setError] = useState("");
  const [note,setNote] = useState("");
  const [busy,setBusy] = useState(false);
  const [reading,setReading] = useState(false);
  const [editing,setEditing] = useState<GasBill | null>(null);
  const [file,setFile] = useState<File | null>(null);
  const [fields,setFields] = useState({start:"",end:"",amount:"",usage:"",unit:"CCF"});
  const disclosure = useRef<HTMLDetailsElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const generation = useRef(0);
  async function refresh() {
    try {
      const r = await fetch("/api/heat/bills",{method:"POST",headers:{"Content-Type":"application/json"},body:"{}"});
      const json = await r.json(); if (!r.ok) throw new Error(json.error);
      setData(json); setError("");
    } catch(e) { setError(e instanceof Error ? e.message : "Could not load bill history."); }
  }
  useEffect(() => { void refresh(); },[]);
  function reset() {
    generation.current++; setReading(false); setFile(null); setEditing(null);
    setFields({start:"",end:"",amount:"",usage:"",unit:"CCF"});
    if (fileInput.current) fileInput.current.value = "";
  }
  async function readFile(f: File | null) {
    const token = ++generation.current;
    setFile(f); setNote("");
    if (!f) { setReading(false); return; }
    if (f.size > 3_000_000) { setNote("Use a PDF or photo smaller than 3 MB."); setFile(null); setReading(false); return; }
    setReading(true);
    try {
      const form = new FormData(); form.set("file",f);
      const r = await fetch("/api/heat/bills/extract",{method:"POST",body:form});
      const json = await r.json(); if (!r.ok) throw new Error(json.error);
      if (token !== generation.current) return;
      setFields({start:json.start ?? "",end:json.end ?? "",amount:json.amount?.toString() ?? "",usage:json.usage?.toString() ?? "",unit:json.unit ?? "CCF"});
      setNote("Check these numbers against your bill, then save.");
    } catch(e) { if (token === generation.current) setNote(e instanceof Error ? e.message : "Enter the bill details below."); }
    finally { if (token === generation.current) setReading(false); }
  }
  async function save(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setNote("");
    try {
      const form = new FormData(); Object.entries(fields).forEach(([k,v]) => form.set(k,v));
      if (file) form.set("file",file); if (editing) form.set("id",editing.id);
      const r = await fetch("/api/heat/bills",{method:"POST",body:form});
      const json = await r.json(); if (!r.ok) throw new Error(json.error);
      setData(json); reset(); setNote("Bill saved. Your comparison and estimate are updated.");
    } catch(e) { setNote(e instanceof Error ? e.message : "Bill was not saved."); }
    finally { setBusy(false); }
  }
  function edit(bill: GasBill) {
    reset(); setEditing(bill); setFields({start:bill.start,end:bill.end,amount:String(bill.amount),usage:bill.usage == null ? "" : String(bill.usage),unit:bill.unit});
    setNote("Correct the details, then save. Replacing the file is optional.");
    if (disclosure.current) { disclosure.current.open = true; disclosure.current.scrollIntoView({behavior:"smooth",block:"center"}); }
  }
  const f = data?.forecast;
  const current = data?.outlook;
  const bill = data?.bills[0];
  const score = bill?.comparison;
  const peak = Math.max(1,...(data?.bills ?? []).flatMap(b => [b.amount,b.comparison?.guess ?? 0]));
  return <section className="heat-bill heat-card" aria-label="Spire gas bill">
    <div className="heat-section-head"><div><p className="heat-eyebrow">SPIRE · GAS ONLY</p><h2>My monthly guess</h2></div><span className="heat-pill">{f ? monthName(f.month) : "Learning"}</span></div>
    <div className="heat-bill-grid">
      <div>
        <p className="heat-bill-amount">{f ? money(f.guess) : "—"}<span> / month</span></p>
        <p>{f ? `${money(f.low)}–${money(f.high)} rough range · early estimate` : data ? "Needs 3 recent days with enough readings." : "Loading your estimate…"}</p>
        {f && <div className="heat-bill-split" aria-label={`Heating ${money(f.heating)}, fees and other gas allowance ${money(f.allowance)}`}><div style={{flex:f.heating || 1}}/><div style={{flex:f.allowance}}/></div>}
        {f && <p className="heat-small">Heating {money(f.heating)} <span className="heat-separator">/</span> Other gas + fees allowance {money(f.allowance)}</p>}
        {current && f && Math.abs(current.guess - f.guess) >= 1 && <p className="heat-outlook">Latest outlook <strong>{money(current.guess)}</strong> · original guess stays saved</p>}
        {f && !current && <p className="heat-small">Saved estimate · waiting for fresh data to update the outlook.</p>}
      </div>
      <div className="heat-bill-score">
        <span aria-hidden="true" className="heat-score-icon">≈</span>
        <h3>{score ? `${money(Math.abs(score.error))} ${score.error >= 0 ? "under" : "over"}` : "Let’s see how close"}</h3>
        <p>{score ? `Our ${money(score.guess)} guess vs ${money(bill!.amount)} actual.` : bill ? "Bill saved. No advance guess for those dates." : "Add a bill to compare the guess with reality."}</p>
        {bill && <p className="heat-small">{dateName(bill.start)}–{dateName(bill.end)} bill</p>}
        {score && Math.abs(score.error) > score.guess * .15 && <p className="heat-small">Plan review needed · check rates, weather & comfort.</p>}
        {score && <p className="heat-small">{score.percent == null ? "Zero-charge bill" : `${score.percent.toFixed(1)}% error`}{score.late ? " · guess made during the period" : ""}</p>}
        <button className="heat-button" onClick={() => { if(disclosure.current) {disclosure.current.open = true; disclosure.current.scrollIntoView({behavior:"smooth",block:"center"});} }}>Upload a bill</button>
      </div>
    </div>
    {error && <p role="alert">{error} <button className="heat-link" onClick={() => void refresh()}>Retry</button></p>}
    <details className="heat-disclosure" ref={disclosure}>
      <summary>{editing ? "Edit saved bill" : "Add your Spire bill"}</summary>
      <form onSubmit={save} className="heat-bill-form">
        <label className="heat-file">{reading ? "Reading your bill…" : file?.name || (editing ? "Replace PDF / photo (optional)" : "Choose PDF or photo")}
          <input ref={fileInput} type="file" accept="application/pdf,image/jpeg,image/png,image/webp" disabled={busy || reading} onChange={e => void readFile(e.target.files?.[0] ?? null)}/>
        </label>
        <p className="heat-small">Up to 3 MB · private to Heat. Auto-read, then check the details.</p>
        <div className="heat-form-grid">
          <label>Service starts<input required type="date" value={fields.start} disabled={reading || busy} onChange={e => setFields({...fields,start:e.target.value})}/></label>
          <label>Service ends<input required type="date" value={fields.end} disabled={reading || busy} onChange={e => setFields({...fields,end:e.target.value})}/></label>
          <label>Current charges ($)<input required type="number" min="0" max="10000" step="0.01" value={fields.amount} disabled={reading || busy} onChange={e => setFields({...fields,amount:e.target.value})}/></label>
          <label>Gas used (optional)<input type="number" min="0" max="10000" step="0.001" value={fields.usage} disabled={reading || busy} onChange={e => setFields({...fields,usage:e.target.value})}/></label>
          <label>Usage unit<select value={fields.unit} disabled={reading || busy} onChange={e => setFields({...fields,unit:e.target.value})}><option>CCF</option><option>therms</option></select></label>
        </div>
        <p className="heat-small">Use this period’s charges, including fees and tax. Leave out old balances, late fees and budget payments. Service dates include both days.</p>
        <div className="heat-actions"><button className="heat-button" disabled={busy || reading || (!file && !editing)}>{busy ? "Saving…" : "Confirm & save bill"}</button>{editing && <button type="button" disabled={busy} className="heat-link" onClick={reset}>Cancel edit</button>}</div>
        <p role="status" aria-live="polite">{note}</p>
      </form>
    </details>
    {!!data?.bills.length && <details className="heat-disclosure">
      <summary>Guess vs actual <span className="heat-small">{data.bills.length} bill{data.bills.length === 1 ? "" : "s"}</span></summary>
      <div className="heat-bill-history">{data.bills.slice(0,12).map(b => <article key={b.id}>
        <div className="heat-section-head"><h3>{dateName(b.start)} – {dateName(b.end)}, {b.end.slice(0,4)}</h3><button className="heat-link" onClick={() => edit(b)}>Edit</button></div>
        <div className="heat-compare-row"><span>Guess</span><div><i style={{width:`${(b.comparison?.guess ?? 0) / peak * 100}%`}}/></div><strong>{b.comparison ? money(b.comparison.guess) : "—"}</strong></div>
        <div className="heat-compare-row actual"><span>Actual</span><div><i style={{width:`${b.amount / peak * 100}%`}}/></div><strong>{money(b.amount)}</strong></div>
        <p className="heat-small">{b.comparison ? `${money(Math.abs(b.comparison.error))} ${b.comparison.error >= 0 ? "under" : "over"}${b.comparison.late ? " · mid-period guess" : ""}` : "No advance guess saved"} · <a className="heat-link" href={`/api/heat/bills/${b.id}`}>Download bill</a></p>
      </article>)}</div>
    </details>}
    <details className="heat-disclosure">
      <summary>How the guess learns</summary>
      <p>Recent burner runtime, projected over the month. The range allows for changing weather. It is a rough estimate, not a metered bill or a weather forecast.</p>
      <p>The $35 monthly allowance covers fees, tax and other gas use as a starting guess, not a verified Spire rate. The range allows $20–$60 for that portion. Electricity is separate.</p>
      {f && <p>Saved {dateName(f.createdAt.slice(0,10))} from {f.sampleDays} days ({dateName(f.sampleFrom)}–{dateName(f.sampleTo)}). Days need at least 18 observed hours; missing hours are scaled to a full day. The original guess is never rewritten.</p>}
      <p>{data?.calibration.bills ? `${data.calibration.bills} matched bill(s) now adjust the heating estimate by ${Math.round((data.calibration.factor-1)*100)}%. New monthly guesses use this correction.` : "A confirmed bill can tune future guesses once readings cover at least 80% of its service dates. Older bills stay in history until there is enough matching data."}</p>
      <p>Comparisons use your exact service dates, prorating saved monthly guesses. A month without an advance guess gets no accuracy score.</p>
      <p>{score && Math.abs(score.error) > score.guess * 0.15 ? "Review needed: the bill differs by more than 15%. Check rates, other gas use and comfort before changing the heating schedule." : "Bills refine the cost estimate. Heating-plan reviews also need weather and comfort readings; a bill alone does not change thermostat settings."}</p>
    </details>
  </section>;
}
