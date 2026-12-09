import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { parsePlannerEvents, plannerEventErrorReason, heatCommandSchema } from "./planner-schema";

const event = () => ({ id: randomUUID(), ts: new Date().toISOString(), kind: "decision", mode: "shadow", season: "heat", inputs: { sensors: { living_f: 69 } }, plan: { target_f: 70 }, devices: {}, why: "Shadow proposal" });
test("planner preserves decision data and deduplicates UUIDs", () => {
  const e = event(); const result = parsePlannerEvents([e, e]);
  assert.equal(result.length, 1); assert.equal(result[0].plan?.target_f, 70);
});
test("planner rejects secret fields, incomplete learning, bad dates and oversized batches", () => {
  assert.throws(() => parsePlannerEvents([{ ...event(), inputs: { token: "forbidden" } }]));
  assert.throws(() => parsePlannerEvents([{ ...event(), kind: "learned" }]));
  assert.throws(() => parsePlannerEvents([{ ...event(), ts: "2035-01-01T00:00:00Z" }]));
  assert.throws(() => parsePlannerEvents(Array.from({ length: 101 }, event)));
});
test("cooling events fit the same schema", () => {
  assert.equal(parsePlannerEvents([{ ...event(), season: "cool" }])[0].season, "cool");
});
test("planner accepts supply probe fields and unknown keys, and still requires core fields", () => {
  const extra = {
    ...event(),
    furnace_supply_f: 118.2,
    future_field: "kept",
    inputs: {
      sensors: { living_f: 69 },
      future_input: "kept",
      probes: {
        ok: true,
        error: null,
        furnace_supply_f: 118.2,
        mac: "aa:bb:cc:dd:ee:ff",
        observed_at: "2026-12-05T22:33:00.123456+00:00",
        extra_probe: true,
      },
    },
  };
  const parsed = parsePlannerEvents([extra])[0];
  assert.equal(parsed.furnace_supply_f, 118.2);
  assert.equal(parsed.future_field, "kept");
  const inputs = parsed.inputs as typeof extra.inputs;
  assert.equal(inputs.future_input, "kept");
  assert.equal(inputs.sensors.living_f, 69);
  assert.equal(inputs.probes.ok, true);
  assert.equal(inputs.probes.error, null);
  assert.equal(inputs.probes.furnace_supply_f, 118.2);
  assert.equal(inputs.probes.mac, "aa:bb:cc:dd:ee:ff");
  assert.equal(inputs.probes.observed_at, "2026-12-05T22:33:00.123456+00:00");
  assert.equal(inputs.probes.extra_probe, true);

  const failedProbe = parsePlannerEvents([{
    ...event(),
    furnace_supply_f: null,
    inputs: { probes: { ok: null, error: "read failed", furnace_supply_f: null, mac: null, observed_at: null } },
  }])[0];
  assert.equal(failedProbe.furnace_supply_f, null);
  assert.equal((failedProbe.inputs as { probes: { error: string } }).probes.error, "read failed");

  const { id: _id, ...missingId } = event();
  try {
    parsePlannerEvents([missingId]);
    assert.fail("missing id should fail");
  } catch (error) {
    const reason = plannerEventErrorReason(error);
    assert.match(reason, /(^|\.)id\b/);
    assert.ok(reason.length <= 180);
    assert.equal(reason.includes(String(extra.id)), false);
  }
  try {
    parsePlannerEvents([{ ...event(), inputs: { token: "forbidden-secret-value" } }]);
    assert.fail("credential field should fail");
  } catch (error) {
    const reason = plannerEventErrorReason(error);
    assert.equal(reason.includes("forbidden-secret-value"), false);
  }
});
test("planner accepts backlog probes with epoch observed_at, nulls, and missing mac or devices", () => {
  const backlog = {
    ...event(),
    furnace_supply_f: 118.2,
    inputs: {
      sensors: { living_f: 69 },
      probes: {
        ok: true,
        observed_at: 1765300000.123,
        furnace_supply_f: null,
        furnace_return_f: null,
        supply_minus_return_f: null,
        outdoor_f: null,
        error: null,
      },
    },
  };
  const parsed = parsePlannerEvents([backlog])[0];
  assert.equal(parsed.furnace_supply_f, 118.2);
  const probes = (parsed.inputs as typeof backlog.inputs).probes;
  assert.equal(probes.ok, true);
  assert.equal(probes.observed_at, 1765300000.123);
  assert.equal(probes.furnace_supply_f, null);
  assert.equal(probes.furnace_return_f, null);
  assert.equal(probes.supply_minus_return_f, null);
  assert.equal(probes.outdoor_f, null);
  assert.equal(probes.error, null);
  assert.equal("mac" in probes, false);
  assert.equal("devices" in probes, false);

  const withDevices = {
    ...event(),
    furnace_supply_f: null,
    inputs: {
      probes: {
        ok: false,
        observed_at: 1765300000.123,
        furnace_supply_f: 118.2,
        furnace_return_f: 68.5,
        supply_minus_return_f: 49.7,
        outdoor_f: 31.4,
        error: "read failed",
        mac: null,
        devices: [{ id: "shelly", on: true }, "extra", null],
      },
    },
  };
  const devices = (parsePlannerEvents([withDevices])[0].inputs as typeof withDevices.inputs).probes.devices;
  assert.deepEqual(devices, [{ id: "shelly", on: true }, "extra", null]);
});
test("browser controls cannot enable live, override bounds or create unlimited holds", () => {
  for (const c of [{ action: "live" }, { action: "warm", target_f: 80 }, { action: "hold", hours: 999 }, { action: "stove", hours: 9 }, { action: "away", mode: "live" }]) {
    assert.equal(heatCommandSchema.safeParse(c).success, false);
  }
  assert.equal(heatCommandSchema.safeParse({ action: "warm", target_f: 71, hours: 2 }).success, true);
});

test("read-only blower telemetry retains watts and runtime and rejects unsafe inconsistencies", () => {
  const blower = { source: "furnace_power", read_only: true, watts: 25.8, running: true, valid: true,
    observed_at: Date.now() / 1000, on_w: 15, off_w: 10, thresholds_provisional: true };
  const e = { id: randomUUID(), ts: new Date().toISOString(), kind: "blower_sample", mode: "shadow", season: "heat",
    inputs: { blower }, daily: { date: "2026-11-26", blower_h: 0.25, furnace_kwh: 0.00645 } };
  const result = parsePlannerEvents([e])[0];
  assert.equal((result.inputs?.blower as typeof blower).watts, 25.8);
  assert.equal(result.daily?.blower_h, 0.25);
  for (const change of [{ read_only: false }, { watts: -1 }, { watts: null }, { valid: false }, { off_w: 20 }]) {
    assert.throws(() => parsePlannerEvents([{ ...e, inputs: { blower: { ...blower, ...change } } }]));
  }
  assert.equal(parsePlannerEvents([{ ...e, inputs: { blower: { ...blower, valid: false, running: false, watts: null } } }]).length, 1);
});
