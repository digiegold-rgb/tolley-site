export const MODEL_VERSION = "housing-qualification-timeline-v1";
export type Outcome = { createdAt: Date; reviewedAt: Date; qualified: boolean; timeline: string };
const timelines = ["asap", "30_days", "90_days", "exploring"] as const;
export function timelineGroup(value: unknown): string {
  return typeof value === "string" && timelines.some(t => t === value) ? value : "unspecified";
}
function rate(rows: Outcome[]) { return rows.reduce((sum, r) => sum + Number(r.qualified), 0) / rows.length; }
function model(rows: Outcome[]) {
  const base = rate(rows);
  return Object.fromEntries([...timelines, "unspecified"].map(group => {
    const members = rows.filter(r => timelineGroup(r.timeline) === group);
    const positive = members.reduce((sum, m) => sum + Number(m.qualified), 0);
    return [group, (positive + 10 * base) / (members.length + 10)];
  }));
}
function enough(rows: Outcome[], minimum: number) {
  return rows.length >= minimum && rows.filter(r => r.qualified).length >= 5 && rows.filter(r => !r.qualified).length >= 5;
}
export function evaluate(rows: Outcome[]) {
  const ordered = [...rows].sort((a,b) => +a.createdAt - +b.createdAt);
  const cutoff = ordered[Math.floor(ordered.length * 0.75)]?.createdAt;
  const training = cutoff ? ordered.filter(r => r.createdAt < cutoff && r.reviewedAt < cutoff) : [];
  const holdout = cutoff ? ordered.filter(r => r.createdAt >= cutoff) : [];
  const counts = { modelVersion: MODEL_VERSION, reviewed: rows.length, training: training.length, holdout: holdout.length, splitAt: cutoff ?? null };
  if (!enough(training, 60) || !enough(holdout, 20)) return { ...counts, status: "insufficient_outcomes" as const };
  const baseline = rate(training);
  const probabilities = model(training);
  const brier = (predict: (row: Outcome) => number) =>
    holdout.reduce((sum, row) => sum + (predict(row) - Number(row.qualified)) ** 2, 0) / holdout.length;
  const baselineBrier = brier(() => baseline);
  const candidateBrier = brier(row => probabilities[timelineGroup(row.timeline)]);
  const passed = baselineBrier - candidateBrier >= 0.01;
  return { ...counts, status: passed ? "holdout_passed" as const : "baseline_retained" as const,
    baselineBrier, candidateBrier, rankedTimelines: passed ? Object.entries(model(rows)).sort((a,b) => b[1] - a[1]) : [] };
}
