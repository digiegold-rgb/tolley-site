import Link from "next/link";
import { z } from "zod";

const nonnegative = z.number().finite().nonnegative().nullable().catch(null);
const zipStats = z.object({
  median_listing_price: nonnegative,
  median_days_on_market: nonnegative,
  active_listing_count: nonnegative,
  median_listing_price_yy: z.number().finite().nullable().catch(null),
});
const pulseSchema = z.object({
  date: z.iso.date().nullable().catch(null),
  independence_zips: z.object({
    source: z.string(),
    as_of: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  }).catchall(z.unknown()).nullable().catch(null),
  national: z.object({
    mortgage_30y: z.object({
      as_of: z.iso.date(),
      value: z.number().finite().positive(),
      prev: nonnegative,
    }).nullable().catch(null),
  }).nullable().catch(null),
  links: z.object({ youtube_url: z.url().nullable().catch(null) }).nullable().catch(null),
});
const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const count = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
const percentage = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 1, signDisplay: "exceptZero" });
const calendar = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" });
const month = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
const fullDate = (date: string) => calendar.format(new Date(date));
const sourceMonth = (date: string) => month.format(new Date(`${date}-01`));
const rateText = (value: number) => `${value.toFixed(2)}%`;

function videoUrl(value?: string | null) {
  if (!value) return null;
  const url = new URL(value);
  return url.protocol === "https:" && ["www.youtube.com", "youtube.com", "youtu.be"].includes(url.hostname)
    ? url.href
    : null;
}

export function MarketUpdate({ pulse, sectionId = "market", showRate = true }: { pulse: unknown; sectionId?: string; showRate?: boolean }) {
  const result = pulseSchema.safeParse(pulse);
  const data = result.success ? result.data : null;
  const local = data?.independence_zips?.source.trim().toLowerCase() === "realtor.com" ? data.independence_zips : null;
  const rows = local ? Object.entries(local).flatMap(([zip, value]) => {
    if (!/^\d{5}$/.test(zip)) return [];
    const entry = zipStats.safeParse(value);
    if (!entry.success) return [];
    const stats = entry.data;
    return [stats.median_listing_price, stats.median_days_on_market, stats.active_listing_count].some(value => value !== null)
      ? [{ zip, ...stats }]
      : [];
  }).sort((a,b) => a.zip.localeCompare(b.zip)) : [];
  const askingPrices = rows.flatMap(row => row.median_listing_price === null ? [] : [row.median_listing_price]);
  const minimum = Math.min(...askingPrices);
  const maximum = Math.max(...askingPrices);
  const rate = showRate ? data?.national?.mortgage_30y : null;
  const video = videoUrl(data?.links?.youtube_url);

  return (
    <section id={sectionId} className="housing-market mt-12" aria-labelledby="market-update-title">
      <header className="housing-market-heading">
        <div>
          <h2 id="market-update-title">Kansas City market update</h2>
          {data?.date && <p className="housing-muted mt-1 text-sm">Brief dated <time dateTime={data.date}>{fullDate(data.date)}</time></p>}
        </div>
        {video && <a className="housing-link text-sm font-semibold underline" href={video}>Watch the video brief</a>}
      </header>

      <div className={rate ? "housing-market-grid" : undefined}>
        <section className="housing-panel min-w-0" aria-labelledby="market-zips-heading">
          <div className="housing-market-local">
            <div>
              <h3 id="market-zips-heading" className="text-xl font-semibold tracking-tight">Independence, MO by ZIP</h3>
              {local && rows.length > 0 && <p id="market-zips-period" className="housing-muted mt-1 text-sm">Monthly listing data · <time dateTime={local.as_of}>{sourceMonth(local.as_of)}</time></p>}
            </div>
            {askingPrices.length >= 2 && minimum !== maximum && (
              <p className="housing-market-range">
                <strong>{currency.format(minimum)}–{currency.format(maximum)}</strong>
                <span>Median asking-price range across these ZIPs</span>
              </p>
            )}
          </div>
          {local && rows.length ? (
            <>
              <table className="housing-market-table" aria-labelledby="market-zips-heading" aria-describedby="market-zips-period">
                <thead>
                  <tr>
                    <th scope="col">ZIP</th>
                    <th scope="col">Median asking price</th>
                    <th scope="col">Median days on market</th>
                    <th scope="col">Active listings</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(row => <tr key={row.zip}>
                    <th scope="row"><Link className="housing-link underline" href={`/housing/search?query=${row.zip}`} aria-label={`Find current listings in ZIP ${row.zip}`}>{row.zip}</Link></th>
                    <td>
                      {row.median_listing_price === null ? <MissingStat /> : currency.format(row.median_listing_price)}
                      {row.median_listing_price !== null && row.median_listing_price_yy !== null &&
                      <span className="housing-market-yoy">{percentage.format(row.median_listing_price_yy)} vs. year ago</span>}
                    </td>
                    <td>{row.median_days_on_market === null ? <MissingStat /> : count.format(row.median_days_on_market)}</td>
                    <td>{row.active_listing_count === null ? <MissingStat /> : count.format(row.active_listing_count)}</td>
                  </tr>)}
                </tbody>
              </table>
              <p className="housing-muted mt-4 text-sm leading-relaxed">For current listings, select a ZIP. <a className="housing-link underline" href="https://www.realtor.com/research/data/">Realtor.com Economic Research</a></p>
            </>
          ) : <p className="housing-muted mt-4">Monthly ZIP figures are unavailable. Search current listings or ask Jared about a specific neighborhood.</p>}
        </section>

        {rate && (
          <aside className="housing-panel housing-market-rate" aria-labelledby="market-rate-heading">
            <h3 id="market-rate-heading" className="text-base font-semibold">National 30-year fixed rate</h3>
            <p className="housing-market-rate-value">{rateText(rate.value)}</p>
            <p className="housing-muted mt-1 text-sm">Reported <time dateTime={rate.as_of}>{fullDate(rate.as_of)}</time></p>
            {rate.prev !== null && rate.prev > 0 && <p className="mt-3 text-sm">Previous reading {rateText(rate.prev)}</p>}
            <p className="housing-muted mt-4 text-sm leading-relaxed">Use this national benchmark to compare written lender quotes. <a className="housing-link underline" href="https://fred.stlouisfed.org/series/MORTGAGE30US">Freddie Mac via FRED</a></p>
          </aside>
        )}
      </div>
      <div className="housing-market-actions">
        <div>
          <h3 className="text-lg font-semibold">Compare costs for the homes you’re considering</h3>
          <p className="housing-muted mt-1 text-sm">Estimate the monthly cost of specific homes, or ask Jared for current neighborhood context.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/housing/compare" className="housing-primary">Compare homes</Link>
          <Link href="#ask" className="housing-secondary">Ask Jared</Link>
        </div>
      </div>
    </section>
  );
}

function MissingStat() {
  return <span className="housing-muted"><span aria-hidden="true">—</span><span className="sr-only">Unavailable</span></span>;
}
