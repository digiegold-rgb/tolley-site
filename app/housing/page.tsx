import { PublicOfferDetails } from "@/components/shared/public-offer-details";
import type { Metadata } from "next";
import Link from "next/link";
import { areaBriefs } from "@/lib/housing-intelligence/area-briefs";
import { AskJaredForm } from "@/components/housing/ask-jared-form";
import { HM_AGENT_NAME, HM_BROKERAGE, HM_COMPANY, HM_CONTACT_EMAIL, HM_CONTACT_PHONE } from "@/lib/homes";

export const revalidate = 300;

export const metadata: Metadata = {
  alternates: { canonical: "https://www.tolley.io/housing" },
  title: "Your KC Homes | Jared Tolley | United Real Estate Kansas City",
  description:
    "Connect with Jared Tolley of Your KC Homes LLC at United Real Estate Kansas City. Brokerage information, Kansas City housing updates, and home-buying and selling guidance. Property facts and assistant connections.",
};

type StatCard = { label: string; value: string; delta: string };
type Pulse = {
  date: string;
  brief: {
    headline: string;
    national_bullets: string[];
    local_bullets: string[];
    take: string;
    stat_card: StatCard[];
  };
  links?: { youtube_url?: string | null };
};

async function getPulse(): Promise<{ pulse: Pulse | null; statcardUrl: string | null }> {
  try {
    const base = process.env.NEXT_PUBLIC_SITE_URL || "https://tolley.io";
    const res = await fetch(`${base}/api/housing/pulse`, { next: { revalidate: 300 }, signal: AbortSignal.timeout(5000) });
    if (!res.ok) return { pulse: null, statcardUrl: null };
    const data = await res.json();
    return data?.ready
      ? { pulse: data.pulse as Pulse, statcardUrl: data.statcardUrl ?? null }
      : { pulse: null, statcardUrl: null };
  } catch {
    return { pulse: null, statcardUrl: null };
  }
}

function VideoBriefLink({ url }: { url: string }) {
  return (
    <p className="mt-4 text-center text-sm">
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className="opacity-70 underline underline-offset-2 hover:opacity-100"
      >
        ▶ Watch today&apos;s 60-second video brief
      </a>
    </p>
  );
}

function AreaBriefs() {
  const briefs = areaBriefs();
  const [firstBrief] = briefs;
  const sources = new Map(briefs.map(brief => [brief.source, brief.area.split(", ").at(-1)]));
  const calendar = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" });
  const count = new Intl.NumberFormat("en-US");
  const change = new Intl.NumberFormat("en-US", { signDisplay: "exceptZero" });

  return (
    <section className="mt-12" aria-labelledby="area-briefs-title">
      <h2 id="area-briefs-title" className="text-2xl font-semibold tracking-tight">Housing stock by county</h2>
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
    </section>
  );
}

async function HousingPage() {
  const { pulse, statcardUrl } = await getPulse();
  const youtubeUrl = pulse?.links?.youtube_url || null;
  const dateLabel = pulse
    ? new Date(`${pulse.date}T12:00:00`).toLocaleDateString("en-US", {
        weekday: "long",
        month: "long",
        day: "numeric",
      })
    : null;

  return (
    <main className="housing-container py-6 sm:py-10">
      <div className="grid items-stretch gap-4 lg:grid-cols-[1.7fr_1fr]">
        <section className="housing-hero">
          <h1>Explore Kansas City homes</h1>
          <p className="mt-5 max-w-xl text-lg leading-relaxed">
            Find a home, compare listing facts, and see who supplied them. Talk with Jared about buying, selling, or investing across the Kansas City metro.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link href="/housing/search" className="housing-primary">Find homes</Link>
            <Link href="/housing/compare" className="housing-secondary">Compare homes</Link>
          </div>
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

      {/* Masthead */}
      <section id="market" aria-labelledby="market-update-title" className="mt-12 text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] housing-link">
          KC Housing Daily
        </p>
        <h2 id="market-update-title" className="mt-2 text-2xl font-bold sm:text-3xl">
          {pulse ? pulse.brief.headline : "Kansas City housing updates"}
        </h2>
        <p className="mt-3 text-sm opacity-70">
          {dateLabel ?? "Local guidance for your next move"} · {HM_AGENT_NAME} · {HM_COMPANY}
        </p>
      </section>

      {/* Stat card */}
      {statcardUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={statcardUrl}
          alt="Today's KC housing market stats"
          className="mx-auto mt-8 w-full max-w-[360px] rounded-2xl border border-zinc-200 shadow-lg dark:border-zinc-800"
        />
      ) : null}

      {/* Video brief link — sits under the stat card when there is one */}
      {youtubeUrl && statcardUrl ? <VideoBriefLink url={youtubeUrl} /> : null}

      {/* Stat tiles */}
      {pulse?.brief.stat_card?.length ? (
        <div className="mt-8 grid gap-3 sm:grid-cols-3">
          {pulse.brief.stat_card.map((s) => (
            <div
              key={s.label}
              className="rounded-xl border border-zinc-200 p-4 text-center dark:border-zinc-800"
            >
              <p className="text-xs uppercase tracking-wide opacity-60">{s.label}</p>
              <p className="mt-1 text-2xl font-bold">{s.value}</p>
              <p className="mt-0.5 text-xs opacity-70">{s.delta}</p>
            </div>
          ))}
        </div>
      ) : null}

      {/* Video brief link — falls here when there is no stat card above */}
      {youtubeUrl && !statcardUrl ? <VideoBriefLink url={youtubeUrl} /> : null}

      {/* Bullets */}
      {pulse ? (
        <section className="mt-10 grid gap-8 sm:grid-cols-2">
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wide opacity-60">
              National
            </h2>
            <ul className="mt-3 space-y-2.5 text-[0.95rem] leading-relaxed">
              {pulse.brief.national_bullets.map((b) => (
                <li key={b} className="flex gap-2">
                  <span className="housing-link">▸</span>
                  <span>{b}</span>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wide opacity-60">
              Kansas City &amp; Independence
            </h2>
            <ul className="mt-3 space-y-2.5 text-[0.95rem] leading-relaxed">
              {pulse.brief.local_bullets.map((b) => (
                <li key={b} className="flex gap-2">
                  <span className="housing-link">▸</span>
                  <span>{b}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : (
        <section className="mt-10 rounded-2xl border border-dashed border-zinc-300 p-8 text-center text-sm opacity-70 dark:border-zinc-700">
          A market update is not available right now. Ask Jared about your home, neighborhood,
          or buying plans using the form below.
        </section>
      )}

      {/* The take */}
      {pulse ? (
        <blockquote className="mt-10 rounded-2xl bg-(--tolley-raised) p-6">
          <p className="text-sm font-semibold uppercase tracking-wide opacity-60">The take</p>
          <p className="mt-2 text-lg leading-relaxed">{pulse.brief.take}</p>
        </blockquote>
      ) : null}

      {/* Lead form */}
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

export default function PublicLanding() {
  return <><HousingPage /><PublicOfferDetails name="housing" /></>;
}
