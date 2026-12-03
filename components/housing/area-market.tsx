import Link from "next/link";
import { Suspense } from "react";
import { getCityMarket } from "@/lib/housing-market";
import { loadCityMarketSnapshot } from "@/lib/housing-market-store";
import { areaSearchLink, type HousingArea } from "@/lib/housing-area";
import { AreaMap } from "./area-map";

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const count = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
const month = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
function change(current: number | null, previous: number | null) {
  if (current === null || previous === null || previous <= 0) return null;
  const value = (current - previous) / previous * 100;
  if (Math.abs(value) < .05) return "Unchanged from the previous month";
  return `${Math.abs(value).toFixed(1)}% ${value > 0 ? "higher" : "lower"} than the previous month`;
}

type Snapshot = ReturnType<typeof loadCityMarketSnapshot>;

async function MarketPeriod({ area, snapshot }: { area: HousingArea; snapshot: Snapshot }) {
  const data = getCityMarket(area.name, area.state, await snapshot);
  return <>
    <p className="housing-muted mt-2">{data ? <>Monthly city trends · <time dateTime={data.periodEnd}>{month.format(new Date(data.periodEnd))}</time></> : "City statistics are temporarily unavailable."}</p>
    {data?.isStale && <p className="housing-warning mt-3" role="status">These published figures are more than 90 days old. Ask Jared for an updated market review before relying on them.</p>}
  </>;
}

async function AreaMarketStats({ area, audience, snapshot }: { area: HousingArea; audience: "buyer" | "seller"; snapshot: Snapshot }) {
  const data = getCityMarket(area.name, area.state, await snapshot);
  const rows = data ? [
    { label: "Median asking price", value: data.medianListPrice, previous: data.previous.medianListPrice, format: money, detail: "Asking prices, not closed-sale prices or an estimate for your home." },
    { label: "Active listings", value: data.activeListings, previous: data.previous.activeListings, format: count, detail: "Published city inventory for this month; not a count of today’s search results." },
    { label: "Median days to pending", value: data.medianDaysToPending, previous: data.previous.medianDaysToPending, format: count, detail: "Time from listing to pending—not the time to closing." },
  ] : [];
  return <div>
        {rows.length > 0 && <dl className="housing-local-stats">{rows.map(row=><div className="housing-panel" key={row.label}>
          <dt className="text-sm font-semibold">{row.label}</dt><dd className="mt-2 text-3xl font-bold tabular-nums">{row.value === null ? "Unavailable" : row.format.format(row.value)}</dd>
          {data && change(row.value,row.previous) && <dd className="housing-local-change mt-2 text-sm">{change(row.value,row.previous)}</dd>}
          <dd className="housing-muted mt-2 text-sm">{row.detail}</dd>
        </div>)}</dl>}
        <p className="housing-muted mt-4 text-sm leading-relaxed">{audience === "seller" ? "These city trends help frame a pricing conversation. Your home’s condition, improvements and comparable closed sales need a separate review." : "Use these trends for city context, then check individual homes and the latest listing availability."}</p>
        {data && <p className="housing-muted mt-3 text-sm"><a className="housing-link underline" href={data.sourceUrl}>{data.sourceName}</a>. Monthly data can lag today’s market. Some smaller cities have unavailable measures; we do not substitute a neighboring city’s numbers.</p>}
        <div className="mt-5 flex flex-wrap gap-3">
          {audience === "seller" ? <a className="housing-primary" href="#pricing-review">Request my home’s pricing review</a> : <Link className="housing-primary" href={areaSearchLink(area)}>Find current homes in {area.name}</Link>}
          {audience === "seller" ? <a className="housing-secondary" href="#seller-net">Estimate sale proceeds</a> : <Link className="housing-secondary" href={`/housing/sell?area=${area.id}`}>Selling here?</Link>}
        </div>
      </div>;
}


export function AreaMarket({ area, audience = "buyer" }: { area: HousingArea; audience?: "buyer" | "seller" }) {
  const snapshot = loadCityMarketSnapshot();
  return <section id="market" className="mt-8" aria-labelledby="local-market-title">
    <div className="mb-4">
      <h2 id="local-market-title" className="text-2xl font-bold">{area.name}, {area.state} market snapshot</h2>
      <Suspense fallback={null}><MarketPeriod area={area} snapshot={snapshot}/></Suspense>
    </div>
    <div className="housing-local-grid">
      <Suspense fallback={<div/>}><AreaMarketStats area={area} audience={audience} snapshot={snapshot}/></Suspense>
      <AreaMap area={area}/>
    </div>
  </section>;
}
