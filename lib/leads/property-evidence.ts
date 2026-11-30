export type EvidenceStatus =
  | "verified record"
  | "provider-reported"
  | "estimate"
  | "candidate"
  | "conflicting"
  | "unavailable";
export type Evidence = {
  id: string;
  label: string;
  value: string;
  status: EvidenceStatus;
  source: string | null;
  observedAt: string | null;
  effectiveAt: string | null;
};
export const record = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};
export const records = (v: unknown) => (Array.isArray(v) ? v.map(record) : []);
export const sourceUrl = (v: unknown): string | null => {
  try {
    const u = new URL(String(v));
    return ["https:", "http:"].includes(u.protocol) ? u.href : null;
  } catch {
    return null;
  }
};
const text = (v: unknown) =>
  typeof v === "string" || typeof v === "number" ? String(v) : "";
const date = (v: unknown) =>
  typeof v === "string" && Number.isFinite(Date.parse(v)) ? v : null;
export function propertyIdentity(p: {
  county?: string | null;
  parcelId?: string | null;
  address: string;
  city?: string | null;
  state?: string | null;
  zip?: string | null;
}) {
  const norm = (s: string) =>
    s.toLowerCase().replace(/[.,]/g, "").replace(/\s+/g, " ").trim();
  if (p.county && p.parcelId && p.state)
    return `parcel:${norm(p.state)}:${norm(p.county)}:${norm(p.parcelId)}`;
  if (
    !p.address ||
    !p.city ||
    !p.state ||
    !/^\d{5}(?:-\d{4})?$/.test(p.zip || "")
  )
    return null;
  return `address:${[p.address, p.city, p.state, p.zip].map((s) => norm(s!)).join("|")}`;
}
export function buildEvidence(
  raw: unknown,
  observed?: string | null,
): Evidence[] {
  const r = record(raw),
    out: Evidence[] = [];
  const add = (
    label: string,
    v: unknown,
    status: EvidenceStatus,
    src: unknown,
    at: unknown,
    effective: unknown,
  ) => {
    const value = text(v);
    out.push({
      id: `e${out.length}`,
      label,
      value: value || "Not established",
      status: value ? status : "unavailable",
      source: sourceUrl(src),
      observedAt: date(at),
      effectiveAt: date(effective),
    });
  };
  for (const o of records(r.owners)) {
    add(
      "Owner / representative",
      o.name,
      "candidate",
      o.sourceUrl,
      o.observedAt,
      null,
    );
    if (o.phone)
      add(
        "Phone candidate",
        o.phone,
        "candidate",
        o.sourceUrl,
        o.observedAt,
        null,
      );
    if (o.email)
      add(
        "Email candidate",
        o.email,
        "candidate",
        o.sourceUrl,
        o.observedAt,
        null,
      );
  }
  for (const [key, label] of [
    ["deedHistory", "Recorded deed"],
    ["taxRecords", "Tax record"],
    ["liens", "Lien record"],
  ] as const) {
    for (const item of records(r[key]))
      add(
        label,
        key === "taxRecords"
          ? `${text(item.year)} · billed ${text(item.taxAmount) || "unknown"} · payment status not established`
          : key === "deedHistory"
            ? `${text(item.type)} · ${text(item.grantor)} → ${text(item.grantee)}`
            : `${text(item.type)} · ${text(item.status) || "status unknown"}`,
        "provider-reported",
        item.sourceUrl,
        item.observedAt,
        item.date || item.filedDate,
      );
  }
  for (const s of records(r.socialProfiles))
    add(
      `${text(s.platform)} profile candidate`,
      s.url,
      "candidate",
      s.url,
      s.observedAt,
      null,
    );
  const f = record(r.financialData);
  for (const [k, label] of [
    ["marketValue", "Market value"],
    ["mortgageEstimate", "Modeled mortgage balance"],
    ["equityEstimate", "Modeled equity"],
  ] as const)
    if (f[k] != null) add(label, f[k], "estimate", null, observed, null);
  for (const [name, rawPlugin] of Object.entries(record(r.pluginData))) {
    const p = record(rawPlugin);
    for (const s of records(p.sources))
      if (s.type !== "search")
        add(
          `${name}: source`,
          s.label,
          "provider-reported",
          s.url,
          s.fetchedAt,
          null,
        );
  }
  for (const label of [
    "Verified current payoff",
    "Verified tax-payment history",
  ])
    add(label, null, "unavailable", null, null, null);
  if (!records(r.owners).length)
    add("Owner / representative", null, "unavailable", null, null, null);
  return out;
}
export function evidenceSummary(e: Evidence[]) {
  return {
    facts: e.filter((f) => f.status !== "unavailable").length,
    datedSources: e.filter((f) => f.source && f.observedAt).length,
    candidates: e.filter((f) => f.status === "candidate").length,
    missing: e.filter((f) => f.status === "unavailable").map((f) => f.label),
    contactReady:
      e.some(
        (f) =>
          f.label === "Owner / representative" &&
          f.status === "verified record" &&
          Boolean(f.source && f.observedAt),
      ) &&
      e.some((f) => f.label === "Phone" && f.status === "verified record" && Boolean(f.source && f.observedAt)) &&
      !e.some((f) => f.status === "conflicting"),
  };
}
export function scenario(
  sale: number,
  debt: number,
  costPercent: number,
  repairs: number,
  acquisition: number,
  holding: number,
) {
  if (
    [sale, debt, costPercent, repairs, acquisition, holding].some(
      (v) => !Number.isFinite(v) || v < 0,
    ) ||
    costPercent > 100
  )
    return null;
  const sellingCosts = (sale * costPercent) / 100;
  return {
    sellerNet: sale - sellingCosts - debt - repairs,
    investorMargin: sale - sellingCosts - acquisition - repairs - holding,
  };
}

export function combineEvidence(
  base: Evidence[],
  reviews: Evidence[],
): Evidence[] {
  const aliases: Record<string, string> = {
    Phone: "Phone candidate",
    "Current payoff": "Verified current payoff",
    "Tax-payment history": "Verified tax-payment history",
  };
  const latest = reviews.filter(
    (f, i) => reviews.findIndex((v) => v.label === f.label) === i,
  );
  return [
    ...base
      .filter(
        (f) =>
          !(
            f.status === "unavailable" &&
            latest.some((v) => (aliases[v.label] || v.label) === f.label)
          ),
      )
      .map((f) => {
        const review = latest.find(
          (v) => (aliases[v.label] || v.label) === f.label,
        );
        return review && f.status === "candidate" && review.value !== f.value
          ? { ...f, status: "conflicting" as const }
          : f;
      }),
    ...latest,
  ];
}

export type ListingSignals = {
  status?: string | null;
  daysOnMarket?: number | null;
  listPrice?: number | null;
  originalListPrice?: number | null;
  sqft?: number | null;
};
export function researchSignals(p: ListingSignals) {
  const signals: string[] = [];
  if (p.status)
    signals.push(
      `Saved listing status: ${p.status}. Verify current status and representation before contacting the owner.`,
    );
  if (typeof p.daysOnMarket === "number" && p.daysOnMarket >= 0)
    signals.push(
      `${p.daysOnMarket} recorded days on market. Ask what feedback and offers the previous marketing produced; this does not establish seller urgency.`,
    );
  if (
    typeof p.originalListPrice === "number" &&
    typeof p.listPrice === "number" &&
    p.originalListPrice > 0 &&
    p.listPrice < p.originalListPrice
  )
    signals.push(
      `Asking price decreased ${(((p.originalListPrice - p.listPrice) / p.originalListPrice) * 100).toFixed(1)}%. Compare the timing with sold comparables and changes in condition before recommending another reduction.`,
    );
  if (
    typeof p.sqft === "number" &&
    p.sqft > 0 &&
    typeof p.listPrice === "number" &&
    p.listPrice > 0
  )
    signals.push(
      `Current asking price is approximately $${Math.round(p.listPrice / p.sqft).toLocaleString()} per recorded square foot. Compare similar sold homes, not unmatched area averages.`,
    );
  return signals;
}
