import Link from "next/link";
import { mortgageBenchmark } from "@/lib/housing-mortgage";

export function MortgageBenchmark({ pulse }: { pulse: unknown }) {
  const rate = mortgageBenchmark(pulse);
  const date = rate && new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" }).format(new Date(rate.as_of));
  return <section className="housing-rate-strip" aria-labelledby="mortgage-benchmark-title">
    <div>
      <h2 id="mortgage-benchmark-title" className="text-sm font-semibold">National 30-year fixed mortgage rate</h2>
      <p className="housing-rate-number">{rate ? `${rate.value.toFixed(2)}%` : "Unavailable"}</p>
    </div>
    <div className="housing-rate-context">
      {rate && <>
        <p className="font-semibold">{rate.change === null ? "Weekly benchmark" : rate.change === 0 ? "Unchanged from the previous reading" : `${rate.change < 0 ? "↓ Down" : "↑ Up"} ${Math.abs(rate.change).toFixed(2)} percentage points`}</p>
        <p className="housing-muted text-sm">Reported <time dateTime={rate.as_of}>{date}</time>{rate.prev !== null && <> · Previous {rate.prev.toFixed(2)}%</>}</p>
        {rate.isStale && <p className="housing-muted text-sm">This reading is over two weeks old; check the source for an update.</p>}
      </>}
      <p className="housing-muted text-sm"><a className="housing-link underline" href="https://fred.stlouisfed.org/series/MORTGAGE30US">Freddie Mac via FRED</a> · A national benchmark, not a personal rate or APR quote.</p>
    </div>
    <Link href="/housing/compare" className="housing-secondary">Compare monthly costs →</Link>
  </section>;
}
