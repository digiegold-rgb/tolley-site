import { z } from "zod";
import { chicagoDate } from "./time";

const DAY = 86_400_000;
const round = (n: number) => Math.round(n * 100) / 100;
export const billDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s => {
  const d = new Date(`${s}T12:00:00Z`);
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === s;
});
export const billSchema = z.object({
  start: billDate, end: billDate,
  amount: z.number().finite().min(0).max(10000),
  usage: z.number().finite().min(0).max(10000).nullable(),
  unit: z.enum(["CCF", "therms"]),
}).refine(b => b.end >= b.start && dayCount(b.start, b.end) <= 65, { message: "Use a billing period of 1–65 days." });
export type BillInput = z.infer<typeof billSchema>;
export type GasBill = BillInput & { id: string; createdAt: string; fileName: string };
export type GasDay = { date: string; coverage: number; low: number; high: number };
export type BillForecast = {
  month: string; createdAt: string; low: number; high: number; guess: number;
  heating: number; allowance: number; factor: number; calibrationBills: number;
  sampleDays: number; sampleFrom: string; sampleTo: string; version: 1;
};
export type BillComparison = { guess: number; low: number; high: number; error: number; percent: number | null; late: boolean };
export type BillsView = {
  forecast: BillForecast | null; outlook: BillForecast | null;
  history: BillForecast[];
  bills: (GasBill & { comparison: BillComparison | null })[];
  calibration: ReturnType<typeof calibration>;
};
export function dayCount(start: string, end: string) { return Math.round((Date.parse(end) - Date.parse(start)) / DAY) + 1; }
export function daysInMonth(month: string) { const [y, m] = month.split("-").map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
export function periodDates(start: string, end: string): string[] {
  return Array.from({ length: Math.max(0, Math.min(65, dayCount(start, end))) }, (_, i) => new Date(Date.parse(start) + i * DAY).toISOString().slice(0, 10));
}

/** Provisional whole-bill allowance, NOT a Spire tariff: fees, tax and non-heating gas. */
export const MONTHLY_ALLOWANCE = 35;
function completeDays(days: GasDay[]) {
  return days.filter(d => d.coverage >= 18 && d.coverage <= 25 && Number.isFinite(d.low) && Number.isFinite(d.high) && d.low >= 0 && d.high >= d.low);
}
function dailyMid(d: GasDay) { return (d.low + d.high) / 2 * 24 / d.coverage; }

/** Learn from confirmed charges and runtime for the SAME service dates, never from prediction error alone. */
export function calibration(days: GasDay[], bills: GasBill[], now = new Date()) {
  const usable = completeDays(days);
  const accepted: GasBill[] = [];
  let actual = 0, modeled = 0;
  for (const bill of [...bills].sort((a,b) => b.end.localeCompare(a.end))) {
    if (bill.end >= chicagoDate(now) || Date.parse(bill.createdAt) > now.getTime()) continue;
    if (accepted.some(b => bill.start <= b.end && bill.end >= b.start)) continue;
    const matched = usable.filter(d => d.date >= bill.start && d.date <= bill.end);
    const count = dayCount(bill.start, bill.end);
    if (matched.length / count < 0.8) continue;
    const heat = matched.reduce((s,d) => s + dailyMid(d), 0) * count / matched.length;
    const allowance = periodDates(bill.start, bill.end).reduce((s,d) => s + MONTHLY_ALLOWANCE / daysInMonth(d.slice(0,7)), 0);
    if (heat < 10 || bill.amount <= allowance) continue;
    modeled += heat; actual += bill.amount - allowance; accepted.push(bill);
    if (accepted.length === 3) break;
  }
  // Dampen one-off weather/other-appliance differences; this does not tune thermostats.
  const factor = accepted.length ? round(0.5 + 0.5 * Math.max(0.5, Math.min(2, actual / modeled))) : 1;
  return { factor, bills: accepted.length, billIds: accepted.map(b => b.id) };
}

export function makeForecast(days: GasDay[], bills: GasBill[], now = new Date()): BillForecast | null {
  const today = chicagoDate(now), month = today.slice(0,7);
  const cutoff = new Date(Date.parse(today) - 28 * DAY).toISOString().slice(0,10);
  const sample = completeDays(days).filter(d => d.date < today && d.date >= cutoff).sort((a,b) => b.date.localeCompare(a.date)).slice(0,14);
  if (sample.length < 3 || dayCount(sample[0].date, today) > 4) return null;
  const learned = calibration(days, bills, now), n = daysInMonth(month);
  const low = sample.reduce((s,d) => s + d.low * 24 / d.coverage,0) / sample.length * n * learned.factor;
  const high = sample.reduce((s,d) => s + d.high * 24 / d.coverage,0) / sample.length * n * learned.factor;
  return { month, createdAt: now.toISOString(), guess: round((low+high)/2 + MONTHLY_ALLOWANCE),
    low: round(low * 0.75 + 20), high: round(high * 1.3 + 60), heating: round((low+high)/2),
    allowance: MONTHLY_ALLOWANCE, factor: learned.factor, calibrationBills: learned.bills,
    sampleDays: sample.length, sampleFrom: sample.at(-1)!.date, sampleTo: sample[0].date, version: 1 };
}

/** Inclusive service dates; no fake score when any month lacks a saved advance estimate. */
export function compareBill(bill: GasBill, forecasts: BillForecast[]): BillComparison | null {
  let guess = 0, low = 0, high = 0, late = false;
  for (const date of periodDates(bill.start, bill.end)) {
    const f = forecasts.find(f => f.month === date.slice(0,7));
    if (!f || chicagoDate(new Date(f.createdAt)) >= bill.end || Date.parse(f.createdAt) >= Date.parse(bill.createdAt)) return null;
    const n = daysInMonth(f.month);
    guess += f.guess / n; low += f.low / n; high += f.high / n;
    if (chicagoDate(new Date(f.createdAt)) > bill.start) late = true;
  }
  return { guess: round(guess), low: round(low), high: round(high), error: round(bill.amount - guess),
    percent: bill.amount > 0 ? round(Math.abs(bill.amount - guess) / bill.amount * 100) : null, late };
}
