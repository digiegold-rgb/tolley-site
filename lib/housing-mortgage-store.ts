import "server-only";
import { z } from "zod";
import { mortgageBenchmark } from "./housing-mortgage";

const FRED_CSV = "https://fred.stlouisfed.org/graph/fredgraph.csv";
const DATE = z.iso.date();
const MAX_CSV_BYTES = 8192;
type Reading = { as_of: string; value: number; prev: number | null };

export function parseFredMortgageCsv(body: string, now = Date.now()): Reading | null {
  if (body.length > MAX_CSV_BYTES) return null;
  const [header, ...rows] = body.replace(/^\uFEFF/, "").trim().split(/\r?\n/);
  if (header !== "observation_date,MORTGAGE30US" && header !== "DATE,MORTGAGE30US") return null;
  const observations = new Map<string, number>();
  for (const line of rows) {
    if (!line.trim()) continue;
    const fields = line.split(",");
    if (fields.length !== 2) return null;
    const [date, raw] = fields.map(s => s.trim());
    if (!DATE.safeParse(date).success) return null;
    if (Date.parse(date) > now || raw === "." || raw === "") continue;
    if (!/^\d+(\.\d+)?$/.test(raw)) return null;
    const value = Number(raw);
    if (!Number.isFinite(value) || value <= 0 || value > 100) return null;
    if (observations.has(date) && observations.get(date) !== value) return null;
    observations.set(date, value);
  }
  const dates = [...observations.keys()].sort().reverse();
  if (!dates.length) return null;
  return { as_of: dates[0], value: observations.get(dates[0])!, prev: dates.length > 1 ? observations.get(dates[1])! : null };
}

async function fetchFredReading(now: number): Promise<Reading | null> {
  const url = new URL(FRED_CSV);
  url.searchParams.set("id", "MORTGAGE30US");
  // One cache key per calendar month, with enough observations across holidays.
  const start = new Date(now);
  start.setUTCDate(1);
  start.setUTCMonth(start.getUTCMonth() - 2);
  url.searchParams.set("cosd", start.toISOString().slice(0,10));
  try {
    const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(3000), next: { revalidate: 3600 } });
    if (!response.ok || !response.body || Number(response.headers.get("content-length")) > MAX_CSV_BYTES) return null;
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let body = "", bytes = 0;
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > MAX_CSV_BYTES) {
        await reader.cancel();
        return null;
      }
      body += decoder.decode(chunk.value,{stream:true});
    }
    return parseFredMortgageCsv(body + decoder.decode(), now);
  } catch { return null; }
}

export async function loadMortgagePulse(pulse: unknown) {
  const now = Date.now();
  const [fred, saved] = await Promise.all([
    fetchFredReading(now),
    Promise.resolve(pulse).then(p => mortgageBenchmark(p, now), () => null),
  ]);
  let chosen: Reading | null = fred;
  if (saved && (!fred || saved.as_of > fred.as_of)) chosen = saved;
  if (saved && fred && fred.as_of === saved.as_of && fred.value === saved.value && fred.prev === null) chosen = saved;
  if (!chosen) return null;
  const { as_of, value, prev } = chosen;
  return { national: { mortgage_30y: { as_of, value, prev } } };
}
