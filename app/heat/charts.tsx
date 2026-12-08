"use client";

import { useState } from "react";
import { Bar, CartesianGrid, ComposedChart, Legend, Line, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { FanDayPoint, FanEffectPoint, FurnaceSeriesPoint, HeatDayPoint, HeatSeriesPoint } from "@/lib/heat/types";
import { formatChicagoTime, formatCostRange, formatGap, formatKwh, formatRuntime, formatShortDate, formatTemp, formatUsd } from "@/lib/heat/format";

const W = 360;

const chartTooltip = { background: "#21182e", border: "1px solid #695080", borderRadius: 18, color: "#fff" };
export function TempChart({points}:{points:HeatSeriesPoint[]}) {
  if(points.length<2) return <p className="heat-small">Waiting for more temperature readings.</p>;
  const data=points.flatMap((p,i)=>{
    const item={...p,t:Date.parse(p.t)};
    return i>0 && Date.parse(p.t)-Date.parse(points[i-1].t)>20*60_000 ? [{...item,t:item.t-1,kitchenF:null,loftF:null,outdoorF:null},item] : [item];
  });
  return <><div style={{height:280,width:"100%"}} role="img" aria-label="24-hour temperature graph: living room in peach, loft in purple, outside in blue. Outside is the deck probe when that reading exists. Shading marks heating.">
    <ResponsiveContainer width="100%" height="100%"><ComposedChart data={data} margin={{top:12,right:8,bottom:0,left:0}}>
      <CartesianGrid stroke="#ffffff12" vertical={false}/><XAxis dataKey="t" type="number" domain={["dataMin","dataMax"]} tickFormatter={v=>formatChicagoTime(new Date(v).toISOString())} tick={{fill:"#c7bbd7",fontSize:14}} minTickGap={60} axisLine={false} tickLine={false}/>
      <YAxis domain={["auto","auto"]} tickFormatter={v=>`${Math.round(v)}°`} tick={{fill:"#c7bbd7",fontSize:14}} width={40} axisLine={false} tickLine={false}/>
      {points.slice(0,-1).map((p,i)=>{const end=Date.parse(points[i+1].t);return (p.upstairsHeat || p.downstairsHeat) && end-Date.parse(p.t)<=1200000 ? <ReferenceArea key={p.t} x1={Date.parse(p.t)} x2={end} fill={p.upstairsHeat ? "#ffc29e" : "#b7a2ee"} fillOpacity={.08}/> : null;})}
      <Tooltip contentStyle={chartTooltip} labelFormatter={v=>formatChicagoTime(new Date(Number(v)).toISOString())} formatter={(v)=>typeof v==="number" ? `${v.toFixed(1)}°F` : "—"}/>
      <Line name="Living room" dataKey="kitchenF" stroke="#ffc29e" strokeWidth={3} dot={false} connectNulls={false} isAnimationActive={false}/><Line name="Loft" dataKey="loftF" stroke="#b7a2ee" strokeWidth={3} dot={false} connectNulls={false} isAnimationActive={false}/><Line name="Outside" dataKey="outdoorF" stroke="#a8d8dd" strokeWidth={2} dot={false} connectNulls={false} isAnimationActive={false}/>
      <Legend iconType="circle" wrapperStyle={{fontSize:14,paddingTop:12}}/>
    </ComposedChart></ResponsiveContainer>
  </div><p className="heat-small">Shaded bands: upstairs / basement heating. Tap the graph for readings.</p></>;
}
export function DailyChart({days}:{days:HeatDayPoint[]}) {
  const shown=days.slice(-14);
  if(!shown.length) return <p className="heat-small">Daily history will appear here.</p>;
  const ductDays=shown.filter((d)=>d.furnaceHeatMin != null || d.outdoorDeckAvg != null);
  return <><div style={{height:280,width:"100%"}} role="img" aria-label="Daily upstairs and basement heating hours, with estimated gas cost as a line."><ResponsiveContainer width="100%" height="100%"><ComposedChart data={shown} margin={{top:12,right:0,bottom:0,left:0}}>
    <CartesianGrid stroke="#ffffff12" vertical={false}/><XAxis dataKey="date" tickFormatter={formatShortDate} minTickGap={26} tick={{fill:"#c7bbd7",fontSize:14}} axisLine={false} tickLine={false}/><YAxis yAxisId="hours" tickFormatter={v=>`${v}h`} width={34} tick={{fill:"#c7bbd7",fontSize:14}} axisLine={false} tickLine={false}/><YAxis yAxisId="cost" orientation="right" tickFormatter={v=>`$${v}`} width={36} tick={{fill:"#c7bbd7",fontSize:14}} axisLine={false} tickLine={false}/>
    <Tooltip contentStyle={chartTooltip} labelFormatter={v=>formatShortDate(String(v))} formatter={(v,name)=>typeof v==="number" ? name==="Gas estimate" ? formatUsd(v) : `${v.toFixed(1)} h` : "—"}/>
    <Bar name="Basement" yAxisId="hours" dataKey="downstairsHeatH" stackId="heat" fill="#b7a2ee" maxBarSize={40} isAnimationActive={false}/><Bar name="Upstairs" yAxisId="hours" dataKey="upstairsHeatH" stackId="heat" fill="#ffc29e" radius={[8,8,0,0]} maxBarSize={40} isAnimationActive={false}/><Line name="Gas estimate" yAxisId="cost" dataKey="costMid" stroke="#a8d8dd" strokeWidth={3} dot={{r:3}} connectNulls={false} isAnimationActive={false}/><Legend iconType="circle" wrapperStyle={{fontSize:14,paddingTop:12}}/>
  </ComposedChart></ResponsiveContainer></div>
  {ductDays.length>0 && <ul className="heat-duct-days" aria-label="Furnace heating minutes and average deck temperature by day">{ductDays.map((d)=><li key={d.date}><span>{formatShortDate(d.date)}</span>{d.furnaceHeatMin==null?null:<span>{d.furnaceHeatMin} min heating</span>}{d.outdoorDeckAvg==null?null:<span>Deck {formatTemp(d.outdoorDeckAvg)}</span>}</li>)}</ul>}
  </>;
}

const FURNACE_GAP_MS = 20 * 60_000;

export function FurnaceChart({ points }: { points: FurnaceSeriesPoint[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const plotted = points.filter((p) => p.supplyF != null || p.returnF != null || p.deckF != null);
  if (plotted.length < 2) return <p className="heat-small">Waiting for more duct readings.</p>;
  const padL = 36;
  const padR = 8;
  const h = 220;
  const top = 16;
  const bottom = 196;
  const times = points.map((p) => Date.parse(p.t));
  const t0 = times[0];
  const t1 = times[times.length - 1] || t0 + 1;
  const temps = points.flatMap((p) => [p.supplyF, p.returnF, p.deckF].filter((n): n is number => n != null));
  const tempMin = (temps.length ? Math.min(...temps) : 30) - 4;
  const tempMax = (temps.length ? Math.max(...temps) : 120) + 4;
  const span = tempMax - tempMin || 1;
  const showDeck = points.some((p) => p.deckF != null);
  const x = (t: number) => padL + ((t - t0) / (t1 - t0 || 1)) * (W - padL - padR);
  const y = (v: number) => top + (1 - (v - tempMin) / span) * (bottom - top);
  const bands: { x: number; w: number }[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const gap = times[i + 1] - times[i];
    if (!points[i].heating || gap <= 0 || gap > FURNACE_GAP_MS) continue;
    bands.push({ x: x(times[i]), w: Math.max(0.6, x(times[i + 1]) - x(times[i])) });
  }
  const path = (pick: (p: FurnaceSeriesPoint) => number | null) => {
    let d = "";
    let drawing = false;
    points.forEach((p, i) => {
      const v = pick(p);
      const gap = i > 0 && times[i] - times[i - 1] > FURNACE_GAP_MS;
      if (v == null || gap) {
        drawing = false;
        if (v == null) return;
      }
      d += `${drawing ? "L" : "M"}${x(times[i]).toFixed(1)},${y(v).toFixed(1)} `;
      drawing = true;
    });
    return d.trim();
  };
  const active = points[hover ?? points.length - 1];
  function move(clientX: number, target: SVGSVGElement) {
    const rect = target.getBoundingClientRect();
    const px = ((clientX - rect.left) / rect.width) * W;
    let best = 0;
    let bestDist = Infinity;
    times.forEach((t, i) => {
      const dist = Math.abs(x(t) - px);
      if (dist < bestDist) {
        best = i;
        bestDist = dist;
      }
    });
    setHover(best);
  }
  const rise = active.deltaF == null ? "—" : `${active.deltaF.toFixed(1)}°`;
  return (
    <div>
      <svg
        viewBox={`0 0 ${W} ${h}`}
        className="h-[230px] w-full touch-pan-y"
        role="img"
        aria-label="24-hour upstairs furnace supply and return temperatures. The shaded deck is included when it was reported. Shaded bands mark heating, a rise of about 20 degrees or more."
        onPointerMove={(e) => move(e.clientX, e.currentTarget)}
        onPointerLeave={() => setHover(null)}
      >
        {[0, 0.5, 1].map((step) => {
          const value = tempMin + span * step;
          const yy = y(value);
          return (
            <g key={step}>
              <line x1={padL} x2={W - padR} y1={yy} y2={yy} stroke="rgba(255,255,255,0.08)" />
              <text x={0} y={yy + 3} fill="rgba(255,255,255,0.45)" fontSize="10">{Math.round(value)}°</text>
            </g>
          );
        })}
        {bands.map((rect, i) => (
          <rect key={i} x={rect.x} y={top} width={rect.w} height={bottom - top} fill="rgba(255,194,158,0.22)" />
        ))}
        {showDeck && <path d={path((p) => p.deckF)} fill="none" stroke="#a8d8dd" strokeWidth="1.6" />}
        <path d={path((p) => p.returnF)} fill="none" stroke="#b7a2ee" strokeWidth="2" />
        <path d={path((p) => p.supplyF)} fill="none" stroke="#ffc29e" strokeWidth="2.2" />
        {hover != null && <line x1={x(times[hover])} x2={x(times[hover])} y1={top} y2={bottom} stroke="rgba(255,255,255,0.45)" />}
      </svg>
      <p className="heat-small">
        {formatChicagoTime(active.t)} · Supply {formatTemp(active.supplyF)} · Return {formatTemp(active.returnF)} · Rise {rise}
        {showDeck ? ` · Deck ${formatTemp(active.deckF)}` : ""}
        {active.heating ? " · Heating" : ""}
      </p>
      <div className="heat-legend">
        <span><i className="heat-swatch" style={{ background: "#ffc29e" }} /> Supply</span>
        <span><i className="heat-swatch" style={{ background: "#b7a2ee" }} /> Return</span>
        {showDeck && <span><i className="heat-swatch" style={{ background: "#a8d8dd" }} /> Deck</span>}
        <span><i className="heat-swatch" style={{ background: "rgba(255,194,158,0.45)" }} /> Heating</span>
      </div>
    </div>
  );
}

export function FanEffectChart({ points }: { points: FanEffectPoint[] }) {
  const [hover, setHover] = useState<number | null>(null);
  if (points.length < 2) {
    return <p className="text-sm text-white/50">Not enough readings in the last 24 hours to show the fan&apos;s effect.</p>;
  }
  const padL = 36;
  const padR = 28;
  const h = 248;
  const tempTop = 14;
  const tempBottom = 156;
  const gapTop = 178;
  const gapBottom = 232;
  const times = points.map((p) => Date.parse(p.t));
  const t0 = times[0];
  const t1 = times[times.length - 1] || t0 + 1;
  const temps = points.flatMap((p) => [p.kitchenF, p.loftF].filter((n): n is number => n != null));
  const tempMin = (temps.length ? Math.min(...temps) : 60) - 1.5;
  const tempMax = (temps.length ? Math.max(...temps) : 80) + 1.5;
  const tempSpan = tempMax - tempMin || 1;
  const gaps = points.map((p) => p.gapF).filter((n): n is number => n != null);
  const gapMinRaw = gaps.length ? Math.min(0, ...gaps) : -1;
  const gapMaxRaw = gaps.length ? Math.max(0, ...gaps) : 1;
  const gapPad = Math.max(0.4, (gapMaxRaw - gapMinRaw) * 0.15);
  const gapMin = gapMinRaw - gapPad;
  const gapMax = gapMaxRaw + gapPad;
  const gapSpan = gapMax - gapMin || 1;
  const x = (t: number) => padL + ((t - t0) / (t1 - t0)) * (W - padL - padR);
  const yTemp = (v: number) => tempTop + (1 - (v - tempMin) / tempSpan) * (tempBottom - tempTop);
  const yGap = (v: number) => gapTop + (1 - (v - gapMin) / gapSpan) * (gapBottom - gapTop);
  const bands: { x: number; w: number }[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    if (points[i].fanOn !== true) continue;
    const left = x(times[i]);
    const right = x(times[i + 1]);
    bands.push({ x: left, w: Math.max(0.5, right - left) });
  }
  const path = (pick: (p: FanEffectPoint) => number | null, y: (v: number) => number) => {
    let d = "";
    let drawing = false;
    points.forEach((p, i) => {
      const v = pick(p);
      if (v == null) {
        drawing = false;
        return;
      }
      d += `${drawing ? "L" : "M"}${x(times[i]).toFixed(1)},${y(v).toFixed(1)} `;
      drawing = true;
    });
    return d.trim();
  };
  const active = points[hover ?? points.length - 1];
  function move(clientX: number, target: SVGSVGElement) {
    const rect = target.getBoundingClientRect();
    const px = ((clientX - rect.left) / rect.width) * W;
    let best = 0;
    let bestDist = Infinity;
    times.forEach((t, i) => {
      const dist = Math.abs(x(t) - px);
      if (dist < bestDist) {
        best = i;
        bestDist = dist;
      }
    });
    setHover(best);
  }

  return (
    <div>
      <svg
        viewBox={`0 0 ${W} ${h}`}
        className="h-[260px] w-full touch-pan-y"
        role="img"
        aria-label="Loft and kitchen temperature, and the loft minus kitchen gap, for the last 24 hours. Shaded bands mark when the loft fan was on."
        onPointerMove={(e) => move(e.clientX, e.currentTarget)}
        onPointerLeave={() => setHover(null)}
      >
        {[0, 0.5, 1].map((step) => {
          const value = tempMin + tempSpan * step;
          const yy = yTemp(value);
          return (
            <g key={step}>
              <line x1={padL} x2={W - padR} y1={yy} y2={yy} stroke="rgba(255,255,255,0.08)" />
              <text x={0} y={yy + 3} fill="rgba(255,255,255,0.45)" fontSize="10">
                {Math.round(value)}°
              </text>
            </g>
          );
        })}
        {bands.map((rect, i) => (
          <rect key={i} x={rect.x} y={tempTop} width={rect.w} height={gapBottom - tempTop} fill="rgba(134,239,172,0.22)" />
        ))}
        <path d={path((p) => p.loftF, yTemp)} fill="none" stroke="#c4b5fd" strokeWidth="1.8" />
        <path d={path((p) => p.kitchenF, yTemp)} fill="none" stroke="#f8f3ff" strokeWidth="2" />
        <line x1={padL} x2={W - padR} y1={yGap(0)} y2={yGap(0)} stroke="rgba(255,255,255,0.28)" strokeDasharray="3 3" />
        <text x={W - padR + 4} y={yGap(0) + 3} fill="rgba(255,255,255,0.45)" fontSize="10">0</text>
        <path d={path((p) => p.gapF, yGap)} fill="none" stroke="#86efac" strokeWidth="1.7" />
        <text x={0} y={gapTop + 8} fill="rgba(134,239,172,0.8)" fontSize="10">gap</text>
        {hover != null && (
          <line x1={x(times[hover])} x2={x(times[hover])} y1={tempTop} y2={gapBottom} stroke="rgba(255,255,255,0.45)" />
        )}
      </svg>
      <p className="mt-1 text-sm text-white/70">
        {formatChicagoTime(active.t)} · Living room {formatTemp(active.kitchenF)} · Loft {formatTemp(active.loftF)} · Gap {formatGap(active.gapF)}
        {active.fanOn == null ? "" : active.fanOn ? " · Fan on" : " · Fan off"}
      </p>
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-sm text-white/55">
        <span><i className="mr-1 inline-block h-2 w-2 rounded-sm bg-[#f8f3ff]" /> Living room</span>
        <span><i className="mr-1 inline-block h-2 w-2 rounded-sm bg-[#c4b5fd]" /> Loft</span>
        <span><i className="mr-1 inline-block h-2 w-3 bg-[#86efac]" /> Loft − kitchen</span>
        <span><i className="mr-1 inline-block h-2 w-2 rounded-sm bg-[#86efac]/40" /> Fan on</span>
      </div>
    </div>
  );
}

export function FanDailyChart({ days }: { days: FanDayPoint[] }) {
  const shown = days.slice(-14);
  const [hover, setHover] = useState<number | null>(null);
  if (!shown.length) return <p className="text-sm text-white/50">No daily fan readings yet.</p>;
  const padL = 32;
  const padR = 8;
  const h = 168;
  const inner = W - padL - padR;
  const slot = inner / shown.length;
  const maxHours = Math.max(1, ...shown.map((d) => d.runtimeH));
  const y = (v: number) => 16 + (1 - v / (maxHours * 1.15)) * 112;
  const active = shown[hover ?? shown.length - 1];
  const cost = active.cost == null ? "—" : formatUsd(active.cost);

  return (
    <div>
      <svg viewBox={`0 0 ${W} ${h}`} className="h-[170px] w-full touch-pan-y" role="img" aria-label="Loft fan runtime hours for recent days.">
        <line x1={padL} x2={W - padR} y1={y(0)} y2={y(0)} stroke="rgba(255,255,255,0.12)" />
        <text x={0} y={24} fill="rgba(255,255,255,0.45)" fontSize="10">{maxHours < 1 ? `${Math.round(maxHours * 60)}m` : `${maxHours.toFixed(0)}h`}</text>
        {shown.map((d, i) => {
          const bx = padL + slot * i + slot * 0.18;
          const bw = slot * 0.64;
          const height = Math.max(0, y(0) - y(Math.max(0, d.runtimeH)));
          return (
            <g key={d.date} onPointerEnter={() => setHover(i)}>
              <rect x={bx} y={y(0) - height} width={bw} height={height} fill="#86efac" opacity={hover == null || hover === i ? 0.95 : 0.4} />
            </g>
          );
        })}
        <text x={padL} y={162} fill="rgba(255,255,255,0.45)" fontSize="10">{formatShortDate(shown[0].date)}</text>
        <text x={W - padR - 36} y={162} fill="rgba(255,255,255,0.45)" fontSize="10">{formatShortDate(shown[shown.length - 1].date)}</text>
      </svg>
      <p className="mt-1 text-sm text-white/70">
        {formatShortDate(active.date)} · {formatRuntime(active.runtimeH)} · {active.cycles} on-cycle{active.cycles === 1 ? "" : "s"} · {formatKwh(active.kwh)} · {cost}
      </p>
    </div>
  );
}

export function CcfChart({ days, baseline }: { days: HeatDayPoint[]; baseline: number }) {
  const shown = days.filter((d) => d.ccfPerHdd != null).slice(-30);
  if (!shown.length) return <p className="text-sm text-white/50">No degree-day rows yet.</p>;
  const padL = 36;
  const padR = 8;
  const h = 140;
  const inner = W - padL - padR;
  const slot = inner / shown.length;
  const max = Math.max(baseline * 1.4, ...shown.map((d) => d.ccfPerHdd ?? 0)) * 1.1;
  const y = (v: number) => 12 + (1 - v / max) * (h - 32);
  return (
    <svg viewBox={`0 0 ${W} ${h}`} className="h-[150px] w-full" role="img" aria-label={`CCF per heating degree-day compared with a ${baseline} baseline.`}>
      <line x1={padL} x2={W - padR} y1={y(baseline)} y2={y(baseline)} stroke="#f0c14a" strokeDasharray="4 3" />
      <text x={0} y={y(baseline) + 3} fill="#f0c14a" fontSize="10">{baseline.toFixed(2)}</text>
      {shown.map((d, i) => {
        const value = d.ccfPerHdd ?? 0;
        const x = padL + slot * i + slot * 0.2;
        const bw = slot * 0.6;
        const top = y(value);
        return <rect key={d.date} x={x} y={top} width={bw} height={Math.max(0, y(0) - top)} fill={value <= baseline ? "#86efac" : "#fb923c"} />;
      })}
    </svg>
  );
}
