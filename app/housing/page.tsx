import { PublicOfferDetails } from "@/components/shared/public-offer-details";
import type { Metadata } from "next";
import Link from "next/link";
import { cache, Suspense } from "react";
import { SeasonalAccent } from "@/components/housing/seasonal-accent";
import { MortgageBenchmark } from "@/components/housing/mortgage-benchmark";
import { loadMortgagePulse } from "@/lib/housing-mortgage-store";
import { resolveHousingArea } from "@/lib/housing-area-server";
import { areaSearchLink } from "@/lib/housing-area";
import { HousingAreaPicker } from "@/components/housing/area-picker";
import { AreaMarket } from "@/components/housing/area-market";
import { areaBriefs } from "@/lib/housing-intelligence/area-briefs";
import { MarketUpdate } from "@/components/housing/market-update";
import { AskJaredForm } from "@/components/housing/ask-jared-form";
import { HM_AGENT_NAME, HM_BROKERAGE, HM_COMPANY, HM_CONTACT_EMAIL, HM_CONTACT_PHONE } from "@/lib/homes";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  alternates: { canonical: "https://www.tolley.io/housing" },
  title: "Your KC Homes | Jared Tolley | United Real Estate Kansas City",
  description:
    "Connect with Jared Tolley of Your KC Homes LLC at United Real Estate Kansas City. Brokerage information, Kansas City housing updates, and home-buying and selling guidance. Property facts and assistant connections.",
};

const getPulse = cache(async (): Promise<unknown> => {
  try {
    const base = process.env.NEXT_PUBLIC_SITE_URL || "https://tolley.io";
    const res = await fetch(`${base}/api/housing/pulse`, { next: { revalidate: 300 }, signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const data = await res.json();
    return data?.ready ? data.pulse : null;
  } catch {
    return null;
  }
});

async function BuyerRate() {
  return <MortgageBenchmark pulse={await loadMortgagePulse(getPulse())}/>;
}

function AreaBriefs() {
  const briefs = areaBriefs();
  const [firstBrief] = briefs;
  const sources = new Map(briefs.map(brief => [brief.source, brief.area.split(", ").at(-1)]));
  const calendar = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" });
  const count = new Intl.NumberFormat("en-US");
  const change = new Intl.NumberFormat("en-US", { signDisplay: "exceptZero" });

  return (
    <details className="housing-panel mt-8">
      <summary className="cursor-pointer text-lg font-semibold">Annual housing stock by county</summary>
      {firstBrief ? <>
        <p className="housing-muted mt-2 text-sm">
          Census estimates of all housing units as of {calendar.format(new Date(firstBrief.asOf))}. Changes are measured from {calendar.format(new Date(firstBrief.previousAsOf))}.
        </p>
        <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {briefs.map(brief => (
            <li className="housing-panel" key={brief.area}>
              <h3 className="text-base font-semibold">{brief.area}</h3>
              <p className="mt-2 text-2xl font-bold tabular-nums">{count.format(brief.current)} <span className="text-sm font-normal">housing units</span></p>
              <p className="housing-muted mt-1 text-sm">{change.format(brief.current - brief.previous)} units over one year</p>
            </li>
          ))}
        </ul>
        <div className="housing-muted mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
          <p>{firstBrief.attribution}.</p>
          {Array.from(sources, ([source, state]) => <a key={source} className="housing-link underline" href={source}>{state} estimates (XLSX)</a>)}
        </div>
      </> : <p className="housing-muted mt-2 text-sm">County housing estimates are currently unavailable.</p>}
    </details>
  );
}

async function OlderMarketDetail() {
  const pulse = await getPulse();
  return <details className="housing-panel mt-8"><summary className="cursor-pointer font-semibold">Independence ZIP detail</summary><MarketUpdate pulse={pulse} sectionId="independence-zip-detail" showRate={false} /></details>;
}

async function HousingPage({ searchParams }: { searchParams: Promise<{area?: string | string[]}> }) {
  const selection = await resolveHousingArea((await searchParams).area);
  const {area} = selection;

  return (
    <main className="housing-container py-6 sm:py-10">
      <HousingAreaPicker selection={selection}/>
      <div className="grid items-stretch gap-4 lg:grid-cols-[1.7fr_1fr]">
        <section className="housing-hero housing-seasonal-hero">
          <SeasonalAccent/>
          <p className="housing-hero-eyebrow">Your KC Homes · Free local housing tools</p>
          <h1>Make your next move in {area.name}</h1>
          <div className="mt-4 sm:mt-7 flex flex-wrap gap-3">
            <Link href={areaSearchLink(area)} className="housing-primary">Find homes in {area.name}</Link>
            <Link href={`/housing/sell?area=${area.id}`} className="housing-secondary">Sell my home</Link>
            <a href={`tel:+1${HM_CONTACT_PHONE.replace(/\D/g, "")}`} className="housing-hero-contact">Call Jared →</a>
          </div>
          <p className="mt-5 max-w-xl text-lg leading-relaxed">
            Find homes. Know the costs. Love where you land. Explore your area with free tools and a local agent one call away.
          </p>
        </section>
        <section className="housing-panel flex flex-col justify-center" aria-labelledby="brokerage-title">
          <a href="https://www.unitedrealestatekansascity.com/" className="housing-credit-logos w-fit" aria-label={HM_BROKERAGE}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/homes/united-real-estate-kansas-city.png" alt={`${HM_BROKERAGE} logo`} width={2166} height={944} className="h-auto w-52 max-w-full" />
          </a>
          <h2 id="brokerage-title" className="mt-3 text-xl font-semibold">{HM_BROKERAGE}</h2>
          <p className="housing-muted mt-1 text-sm">Marta Grace · Broker/Owner</p>
          <p className="housing-muted mt-1 text-sm">Brokerage office <a className="underline" href="tel:+18166294494">816-629-4494</a></p>
          <div className="mt-4 flex items-center gap-3 border-t border-slate-200 pt-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/homes/headshot.jpg" alt="" width={56} height={56} className="h-14 w-14 shrink-0 rounded-full object-cover" />
            <div>
              <p className="text-sm font-semibold">{HM_AGENT_NAME} · Real Estate Agent</p>
              <p className="housing-muted text-sm">{HM_COMPANY}</p>
              <a href="#ask" className="housing-link mt-1 inline-block text-sm font-semibold underline">Ask Jared about a home</a>
            </div>
          </div>
        </section>
      </div>

      <Suspense fallback={<div className="housing-rate-strip" role="status">Loading the national mortgage benchmark…</div>}><BuyerRate/></Suspense>
      <AreaMarket area={area}/>
      {area.id === "independence" && <Suspense fallback={null}><OlderMarketDetail/></Suspense>}

      <AreaBriefs />

      <section id="ask" className="housing-panel mt-12 mx-auto max-w-4xl">
        <h2 className="text-2xl font-bold">Ask Jared about YOUR home</h2>
        <p className="mt-1.5 text-sm opacity-70">
          The numbers above are the market. Your house is specific — ask and get a real answer
          from a licensed KC agent.
        </p>
        <div className="mt-6">
          <AskJaredForm />
        </div>
      </section>

      <footer className="mt-12 border-t border-slate-300 pt-6 text-sm leading-relaxed">
        <p className="font-semibold">{HM_BROKERAGE}</p>
        <p>Marta Grace · Broker/Owner · Office: <a href="tel:+18166294494" className="underline">816-629-4494</a></p>
        <p className="mt-2">{HM_AGENT_NAME} · {HM_COMPANY} · <a href={`tel:+1${HM_CONTACT_PHONE.replace(/\D/g, "")}`} className="underline">{HM_CONTACT_PHONE}</a></p>
        <p className="mt-3">Equal Housing Opportunity · <a href={`mailto:${HM_CONTACT_EMAIL}`} className="underline">{HM_CONTACT_EMAIL}</a></p>
        <nav aria-label="Housing legal" className="mt-3 flex gap-5">
          <a href="/privacy" className="underline">Privacy</a>
          <a href="/terms" className="underline">Terms</a>
          <a href="/housing/property-terms" className="underline">Property data terms</a>
        </nav>
      </footer>
    </main>
  );
}

export default function PublicLanding(props: { searchParams: Promise<{area?:string|string[]}> }) {
  return <><HousingPage {...props} /><PublicOfferDetails name="housing" /></>;
}
