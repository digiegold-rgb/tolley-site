import type { FurnaceReading, FurnaceSeriesPoint, FurnaceView, HeatSnapshot } from "./types";
import { HEAT_GAP_MS, addIsoDays, chicagoDate, chicagoDayStartMs } from "./time";

/** Supply at least this much warmer than return counts as the furnace heating. */
export const FURNACE_HEATING_DELTA_F = 20;
/** A heating cycle below this rise is a gentle low-rise warning. Usual gas rise is about 35–70°F. */
export const FURNACE_LOW_RISE_F = 30;

export const EMPTY_FURNACE_READING: FurnaceReading = {
  supplyF: null,
  returnF: null,
  deltaF: null,
};

export function ductKnown(reading: FurnaceReading | undefined): boolean {
  return reading != null && (reading.supplyF != null || reading.returnF != null || reading.deltaF != null);
}

/** Spark's delta when it sent one. Otherwise supply minus return, when both ducts were reported. */
export function resolvedDeltaF(reading: FurnaceReading | undefined): number | null {
  if (!reading) return null;
  if (reading.deltaF != null && Number.isFinite(reading.deltaF)) return reading.deltaF;
  if (reading.supplyF != null && reading.returnF != null) {
    return Math.round((reading.supplyF - reading.returnF) * 10) / 10;
  }
  return null;
}

export function furnaceState(delta: number | null): "heating" | "idle" | "unknown" {
  if (delta == null || !Number.isFinite(delta)) return "unknown";
  return delta >= FURNACE_HEATING_DELTA_F ? "heating" : "idle";
}

function byTime(a: HeatSnapshot, b: HeatSnapshot): number {
  return Date.parse(a.recordedAt) - Date.parse(b.recordedAt);
}

/**
 * Minutes the upstairs furnace was heating (rise of at least 20°F).
 * A gap longer than 20 minutes is not counted, matching the other heat runtime rules.
 * Null means no duct reading overlapped the window. Zero means the probes reported and the rise stayed under 20°F.
 */
export function furnaceHeatMinutes(snapshots: HeatSnapshot[], fromMs: number, toMs: number): number | null {
  if (toMs <= fromMs) return null;
  const sorted = [...snapshots].filter((s) => Date.parse(s.recordedAt) < toMs).sort(byTime);
  let saw = false;
  let ms = 0;
  for (let i = 0; i < sorted.length; i++) {
    if (!ductKnown(sorted[i].furnace)) continue;
    const startAt = Date.parse(sorted[i].recordedAt);
    const nextAt = i + 1 < sorted.length ? Date.parse(sorted[i + 1].recordedAt) : toMs;
    const start = Math.max(startAt, fromMs);
    const end = Math.min(nextAt, toMs, startAt + HEAT_GAP_MS);
    if (end <= fromMs) continue;
    saw = true;
    if (end <= start) continue;
    const delta = resolvedDeltaF(sorted[i].furnace);
    if (delta != null && delta >= FURNACE_HEATING_DELTA_F) ms += end - start;
  }
  if (!saw) return null;
  return Math.round(ms / 60_000);
}

/** Mean shaded-deck temperature for readings inside [fromMs, toMs). Null when none were reported. */
export function deckAverage(snapshots: HeatSnapshot[], fromMs: number, toMs: number): number | null {
  const values: number[] = [];
  for (const row of snapshots) {
    const t = Date.parse(row.recordedAt);
    if (t < fromMs || t >= toMs || row.outdoorDeckF == null) continue;
    values.push(row.outdoorDeckF);
  }
  if (!values.length) return null;
  return Math.round((values.reduce((sum, n) => sum + n, 0) / values.length) * 10) / 10;
}

export function furnaceDayStats(
  snapshots: HeatSnapshot[],
  date: string,
  now: Date,
): { heatMin: number | null; deckAvg: number | null } {
  const from = chicagoDayStartMs(date);
  const to = Math.min(chicagoDayStartMs(addIsoDays(date, 1)), now.getTime());
  if (to <= from) return { heatMin: null, deckAvg: null };
  return {
    heatMin: furnaceHeatMinutes(snapshots, from, to),
    deckAvg: deckAverage(snapshots, from, to),
  };
}

export function emptyFurnace(): FurnaceView {
  return { hasData: false, now: null, series: [], todayHeatMin: null, todayDeckAvg: null };
}

export function buildFurnace(snapshots: HeatSnapshot[], now = new Date()): FurnaceView {
  if (!snapshots.some((s) => ductKnown(s.furnace))) return emptyFurnace();
  const newest = snapshots.length ? snapshots[snapshots.length - 1] : null;
  const delta = newest ? resolvedDeltaF(newest.furnace) : null;
  const state = furnaceState(delta);
  const from24 = now.getTime() - 24 * 60 * 60 * 1000;
  const series: FurnaceSeriesPoint[] = snapshots
    .filter((s) => {
      const t = Date.parse(s.recordedAt);
      return t >= from24 && t <= now.getTime() + 15 * 60 * 1000;
    })
    .map((s) => {
      const pointDelta = resolvedDeltaF(s.furnace);
      return {
        t: s.recordedAt,
        supplyF: s.furnace?.supplyF ?? null,
        returnF: s.furnace?.returnF ?? null,
        deltaF: pointDelta,
        deckF: s.outdoorDeckF,
        heating: pointDelta != null && pointDelta >= FURNACE_HEATING_DELTA_F,
      };
    });
  const today = furnaceDayStats(snapshots, chicagoDate(now), now);
  return {
    hasData: true,
    now: newest
      ? {
          supplyF: newest.furnace?.supplyF ?? null,
          returnF: newest.furnace?.returnF ?? null,
          deltaF: delta,
          state,
          lowRise: state === "heating" && delta != null && delta < FURNACE_LOW_RISE_F,
          recordedAt: newest.recordedAt,
        }
      : null,
    series,
    todayHeatMin: today.heatMin,
    todayDeckAvg: today.deckAvg,
  };
}
