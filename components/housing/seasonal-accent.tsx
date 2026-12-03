import type { CSSProperties } from "react";

/** Calendar decoration only: never presented as weather or a data refresh time. */
export function SeasonalAccent({ now = new Date() }: { now?: Date }) {
  const month = Number(new Intl.DateTimeFormat("en-US", { month: "numeric", timeZone: "America/Chicago" }).format(now));
  const season = month === 12 || month <= 2 ? "winter" : month <= 5 ? "spring" : month <= 8 ? "summer" : "fall";
  const symbol = { winter: "❄", spring: "✿", summer: "☀", fall: "❧" }[season];
  return <div className={`housing-season housing-season-${season}`} aria-hidden="true">
    {[0, 1, 2, 3, 4].map(index => <span key={index} style={{ "--season-index": index } as CSSProperties}>{symbol}</span>)}
  </div>;
}
