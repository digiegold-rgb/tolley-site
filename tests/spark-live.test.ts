import assert from "node:assert/strict";
import { test } from "node:test";
import { isStale, jobLane, progressValue, readChecks, vitalsSchema } from "../lib/leads/spark-live";

test("missing, expired and future telemetry never counts as fresh", () => {
  const now = Date.now();
  for (const value of [null, "invalid", new Date(now - 121000).toISOString(), new Date(now + 120000).toISOString()]) assert.equal(isStale(value, now), true);
  assert.equal(isStale(new Date(now - 30000).toISOString(), now), false);
});
test("expired leases and exhausted retries need attention; partial is not complete", () => {
  assert.equal(jobLane("running", new Date(0)), "attention");
  assert.equal(jobLane("pending", null, 3), "attention");
  assert.equal(jobLane("partial"), "attention");
  assert.equal(jobLane("complete"), "review");
  assert.equal(jobLane("running", new Date(Date.now() + 60000)), "research");
});
test("step evidence is bounded and excludes raw errors and secrets", () => {
  assert.deepEqual(readChecks(null), []);
  const checks = readChecks({ lookup: { status: "failed", error: "secret-token", startedAt: "invalid", durationMs: 42 }, malformed: { status: "imaginary" } });
  assert.deepEqual(checks, [{ name: "lookup", status: "failed", at: null, durationMs: 42 }]);
  assert.equal(progressValue(200), 100);
  assert.equal(progressValue(NaN), 0);
});
test("vitals omit unrelated infrastructure fields and retain unknown readings", () => {
  const result = vitalsSchema.parse({ gpu: { utilPct: 30, tempC: 45, powerW: 99 }, secret: "never return" });
  assert.equal(result.gpu.utilPct, 30);
  assert.equal(result.mem.usedPct, null);
  assert.equal("secret" in result, false);
});
