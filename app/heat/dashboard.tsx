"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import ReactMarkdown from "react-markdown";
import type { HeatView } from "@/lib/heat/types";
import { formatAge, formatCostRange, formatRuntime, formatTemp, formatUsd, statusLabel } from "@/lib/heat/format";
import { CcfChart, DailyChart, FanDailyChart, FanEffectChart, FurnaceChart, TempChart } from "./charts";
import { PlannerPanel } from "./planner-panel";
import { BillPanel } from "./bill-panel";

export function HeatDashboard({initial,unavailable=false}:{initial:HeatView;unavailable?:boolean}) {
  const [view,setView]=useState(initial);
  const [offline,setOffline]=useState(unavailable);
  const [now,setNow]=useState(Date.now());
  const router=useRouter();
  useEffect(()=>{
    let stopped=false;
    async function pull(){
      setNow(Date.now());
      try {
        const r=await fetch("/api/heat",{cache:"no-store"});
        if(r.status===401){router.refresh();return;}
        if(!r.ok) throw new Error();
        const json=await r.json(); if(!stopped){setView(json);setOffline(false);}
      }catch{if(!stopped)setOffline(true);}
    }
    const id=setInterval(pull,60_000);
    return()=>{stopped=true;clearInterval(id);};
  },[router]);
  const latest=view.latest;
  const probe=latest?.outdoorDeckF ?? null;
  const outside=probe ?? latest?.outdoorF ?? null;
  const outsideCaption=probe!=null ? "Deck probe" : "Outside";
  const furnace=view.furnace;
  const ducts=furnace.now;
  const riseLabel=ducts?.state==="heating" ? "Heating" : ducts?.state==="idle" ? "Idle" : "Rise unknown";
  const age=latest ? Math.max(0,(now-Date.parse(latest.recordedAt))/1000) : 0;
  const stale=!latest || age>1200;
  const status=offline ? "Connection lost" : stale ? "Waiting for readings" : "Reporting";
  return <main className="heat-home">
    <header className="heat-header"><div><p className="heat-eyebrow">CRAZY MONKEY HOME</p><h1>A little cozier.</h1><p className="heat-small">Your home, at a glance.</p></div><div className="heat-status"><span className="heat-pill">{status}</span><span className="heat-small">{latest ? formatAge(age) : "No readings yet"}</span></div></header>
    {view.sample && <p className="heat-notice">Sample readings · this preview is not your live home.</p>}
    {offline && <p role="alert" className="heat-notice">Connection lost. Showing the last available readings.</p>}
    {stale && latest && <p role="alert" className="heat-notice">Readings are over 20 minutes old. Device states below may have changed.</p>}
    <section className="heat-bubbles" aria-label="Room temperatures">
      <article className="heat-bubble"><h2>Living room</h2><p className="heat-number">{formatTemp(latest?.kitchenF ?? null)}</p><p className="heat-small">{latest?.kitchenRh == null ? "Humidity unknown" : `${Math.round(latest.kitchenRh)}% humidity`}</p></article>
      <article className="heat-bubble"><span className="heat-bubble-icon" aria-hidden="true">⌂</span><h2>Loft</h2><p className="heat-number">{formatTemp(latest?.loftF ?? null)}</p><p className="heat-small">{latest?.loftRh == null ? "Humidity unknown" : `${Math.round(latest.loftRh)}% humidity`}</p></article>
      <article className="heat-bubble" aria-label={`Outside ${formatTemp(outside)}, ${outsideCaption}`}><span className="heat-bubble-icon" aria-hidden="true">☁</span><h2>Outside</h2><p className="heat-number">{formatTemp(outside)}</p><p className="heat-small">{outsideCaption}</p></article>
    </section>
    <section className="heat-card" aria-label="Furnace">
      <h2>Furnace</h2>
      <p className="heat-small">Upstairs supply and return. Heating means the supply is about 20° or more above the return.</p>
      {!furnace.hasData ? <p className="heat-small">No duct readings yet.</p> : <>
        <div className="heat-today">
          <article><h3>Supply</h3><strong>{formatTemp(ducts?.supplyF ?? null)}</strong><p>Leaving the furnace</p></article>
          <article><h3>Return</h3><strong>{formatTemp(ducts?.returnF ?? null)}</strong><p>Coming back</p></article>
          <article><h3>Rise</h3><strong>{formatTemp(ducts?.deltaF ?? null)}</strong><p>{riseLabel}</p></article>
        </div>
        {ducts?.lowRise && <p className="heat-hint">Heating, but the rise is under 30°. A healthy gas furnace usually runs about 35–70° warmer on the supply than the return.</p>}
        {(furnace.todayHeatMin != null || furnace.todayDeckAvg != null) && <p className="heat-small">{furnace.todayHeatMin == null ? "Today" : `Today: ${furnace.todayHeatMin} min heating`}{furnace.todayDeckAvg == null ? "" : `${furnace.todayHeatMin == null ? ": deck avg " : " · deck avg "}${formatTemp(furnace.todayDeckAvg)}`}</p>}
        <h3>Supply and return</h3>
        <p className="heat-small">Last 24 hours. Shaded bands are heating cycles.</p>
        <FurnaceChart points={furnace.series} />
      </>}
    </section>
    <BillPanel />
    <section className="heat-card heat-chart-card"><h2>The last 24 hours</h2><p className="heat-small">Room temperatures + when the heat ran</p><TempChart points={view.series24h}/>
      <div className="heat-zones">{[["Upstairs",latest?.upstairs],["Basement",latest?.downstairs]].map(([name,raw])=>{const zone=raw as NonNullable<HeatView["latest"]>["upstairs"]|undefined;return <div key={String(name)} className="heat-zone"><div><strong>{String(name)}</strong><br/><span>{!zone || stale ? "Status unknown" : statusLabel(zone.hvac)}</span></div><strong>{zone?.setpoint == null ? "—" : `${Math.round(zone.setpoint)}°`} <span>set</span></strong></div>;})}</div>
    </section>
    <section className="heat-today" aria-label="Today so far">
      <article><h3>Gas today</h3><strong>{formatCostRange(view.today.costLow,view.today.costHigh)}</strong><p>Runtime estimate</p></article>
      <article><h3>Loft fan</h3><strong>{!view.fan.hasData || stale ? "—" : view.fan.now?.on == null ? "Unknown" : view.fan.now.on ? "On" : "Off"}</strong><p>{formatRuntime(view.fan.today.runtimeH)} today{view.fan.today.cost == null ? "" : ` · ${formatUsd(view.fan.today.cost)}`}</p></article>
      <article><h3>Humidifiers</h3><strong>{!view.humid.hasData || stale ? "—" : view.humid.now?.on == null ? "Unknown" : view.humid.now.on ? "On" : "Off"}</strong><p>{formatRuntime(view.humid.today.runtimeH)} today{view.humid.today.cost == null ? "" : ` · ${formatUsd(view.humid.today.cost)}`}</p></article>
    </section>
    <PlannerPanel />
    <section className="heat-card heat-chart-card"><h2>Heat by day</h2><p className="heat-small">Upstairs + basement runtime, with estimated gas cost</p><DailyChart days={view.days}/></section>
    <details className="heat-card heat-secondary"><summary>Fan, humidity & efficiency details</summary>
      <div className="heat-today"><article><h3>This week</h3><strong>{formatCostRange(view.week.costLow,view.week.costHigh)}</strong><p>Gas + tracked electricity</p></article><article><h3>This month so far</h3><strong>{formatCostRange(view.month.costLow,view.month.costHigh)}</strong><p>Gas + tracked electricity</p></article></div>
      <p className="heat-small">Partial estimates. Furnace electricity, fireplace/wood and water/sewer costs are not included.</p>
      <h3>Loft gap while the fan runs</h3><FanEffectChart points={view.fan.series}/><h3>Loft fan runtime</h3><FanDailyChart days={view.fan.days}/>
      <h3>Gas per degree-day</h3><CcfChart days={view.days} baseline={view.ccf.baseline}/><p className="heat-small">The 0.11 reference is unverified for this home. This comparison does not establish savings.</p>
      <p className="heat-small">Loft fan: {view.fan.now?.decision || "No decision available"}. Humidifiers: {view.humid.now?.decision || "No decision available"}.</p>
    </details>
    <details className="heat-card heat-secondary"><summary>Nightly notes</summary><div className="heat-md">{view.review ? <ReactMarkdown>{view.review.text}</ReactMarkdown> : <p>No nightly review yet.</p>}</div></details>
  </main>;
}
