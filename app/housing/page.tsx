import { PublicOfferDetails } from "@/components/shared/public-offer-details";
import type { Metadata } from "next";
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
    <main className="mx-auto max-w-4xl px-4 py-6 sm:py-10">
      <header style={{ backgroundColor: "#ffffff", color: "#082249" }} className="rounded-2xl border border-slate-200 p-6 shadow-sm sm:p-8">
        <a href="https://www.unitedrealestatekansascity.com/" className="inline-block max-w-full" aria-label={HM_BROKERAGE}>
          {/* Official brokerage artwork, hosted locally for reliable review. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/homes/united-real-estate-kansas-city.png" alt={`${HM_BROKERAGE} logo`} width={2166} height={944} className="h-auto w-80 max-w-full" />
        </a>
        <h1 className="mt-5 text-2xl font-bold sm:text-3xl">{HM_BROKERAGE}</h1>
        <p className="mt-2 text-sm">Marta Grace · Broker/Owner</p>
        <p className="mt-1 text-sm">Brokerage office: <a className="underline underline-offset-4" href="tel:+18166294494">816-629-4494</a></p>
        <div className="mt-6 border-t border-slate-200 pt-6 sm:flex sm:items-center sm:justify-between sm:gap-6">
          <div>
            <h2 className="text-xl font-semibold">{HM_AGENT_NAME} · Real Estate Agent</h2>
            <p className="mt-1 text-base">{HM_COMPANY}</p>
            <p className="mt-2 text-sm">Buying, selling, and investing across the Kansas City metro.</p>
          </div>
          <div className="mt-4 flex shrink-0 flex-col gap-2 text-sm sm:mt-0">
            <a href={`tel:+1${HM_CONTACT_PHONE.replace(/\D/g, "")}`} className="font-semibold underline underline-offset-4">Call {HM_CONTACT_PHONE}</a>
            <a href={`mailto:${HM_CONTACT_EMAIL}`} className="break-all underline underline-offset-4">{HM_CONTACT_EMAIL}</a>
            <a href="#ask" className="mt-1 rounded-lg bg-[#082249] px-4 py-3 text-center font-semibold text-white">Ask Jared about a home</a>
          </div>
        </div>
      </header>

      <section aria-labelledby="idx-preview-title" className="my-8 rounded-xl border border-sky-200 bg-sky-50 p-5 text-slate-900">
        <h2 id="idx-preview-title" className="text-base font-semibold">Find a home. Check the source.</h2>
        <p className="mt-2 text-sm leading-relaxed">Our property search shows permitted listing facts with brokerage attribution and feed-check dates. View current connection status on the search page, or ask Jared about a specific home.</p>
      </section>

      <nav aria-label="Property search" className="flex flex-wrap gap-4"><a href="/housing/search" className="rounded-xl bg-[#082249] px-5 py-3 text-base font-semibold text-white">Open property search</a><a href="/housing/agents" className="px-2 py-3 text-base font-semibold underline">Connect your assistant</a></nav>

      {/* Masthead */}
      <section aria-labelledby="market-update-title" className="mt-12 text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-blue-600">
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
                  <span className="text-blue-600">▸</span>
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
                  <span className="text-emerald-600">▸</span>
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
        <blockquote className="mt-10 rounded-2xl bg-zinc-50 p-6 dark:bg-zinc-900">
          <p className="text-sm font-semibold uppercase tracking-wide opacity-60">The take</p>
          <p className="mt-2 text-lg leading-relaxed">{pulse.brief.take}</p>
        </blockquote>
      ) : null}

      {/* Lead form */}
      <section id="ask" className="mt-12 rounded-2xl border border-zinc-200 p-6 sm:p-8 dark:border-zinc-800">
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
        <p className="mt-3">Equal Housing Opportunity</p>
        <nav aria-label="Housing legal" className="mt-3 flex gap-5">
          <a href="/privacy" className="underline">Privacy</a>
          <a href="/terms" className="underline">Terms</a>
        </nav>
      </footer>
    </main>
  );
}

export default function PublicLanding() {
  return <><HousingPage /><PublicOfferDetails name="housing" /></>;
}
