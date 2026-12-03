import test from "node:test";
import assert from "node:assert/strict";
import { areaBriefs } from "../lib/housing-intelligence/area-briefs";
import { evaluate, type Outcome } from "../lib/housing-intelligence/learning";

const samples = () => Array.from({length:100}, (_,i): Outcome => ({
  createdAt: new Date(2026,0,1+i), reviewedAt:new Date(2026,0,1+i,12),
  qualified: i%2===0, timeline: i%2===0 ? "asap" : "exploring",
}));
test("annual housing counts retain dates and original state-specific sources", () => {
  const rows=areaBriefs();
  assert.equal(rows.length,9);
  assert.equal(new Set(rows.map(r=>r.area)).size,9);
  for(const row of rows) {
    assert.equal(row.asOf,"2025-07-01");
    assert.match(row.source,/^https:\/\/www2\.census\.gov\/.*CO-EST2025-HU-(20|29)\.xlsx$/);
    assert.match(row.sourceSha256,/^[a-f0-9]{64}$/);
  }
});
test("model abstains when few labels, dates tie, or old labels became available too late", () => {
  assert.equal(evaluate([]).status,"insufficient_outcomes");
  assert.equal(evaluate(samples().map(r=>({...r,createdAt:new Date(0)}))).training,0);
  assert.equal(evaluate(samples().map(r=>({...r,reviewedAt:new Date(2030,0)}))).training,0);
});
test("chronological holdout rejects constant predictor and accepts stable timeline effect", () => {
  assert.equal(evaluate(samples().map(r=>({...r,timeline:"unknown"}))).status,"baseline_retained");
  const report=evaluate(samples());
  assert.equal(report.status,"holdout_passed");
  assert.equal(report.training,75);
  assert.equal(report.holdout,25);
  if(report.status==="holdout_passed") assert.equal(report.rankedTimelines[0][0],"asap");
});
