import {matchContactImport} from "../lib/leads/skip-trace-shared";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildEvidence,
  evidenceSummary,
  propertyIdentity,
  scenario,
  combineEvidence,
} from "../lib/leads/property-evidence";
import { inTerritory } from "../lib/leads/territory";
import { normalizeAddress } from "../lib/leads/skip-trace-shared";
test("address identity retains locality and units; incomplete identity is not matched", () => {
  const p = {
    address: "12 Main St #2",
    city: "Kansas City",
    state: "MO",
    zip: "64101",
  };
  assert.notEqual(
    propertyIdentity(p),
    propertyIdentity({ ...p, state: "KS", zip: "66101" }),
  );
  assert.notEqual(
    propertyIdentity(p),
    propertyIdentity({ ...p, address: "12 Main St #3" }),
  );
  assert.equal(propertyIdentity({ ...p, zip: null }), null);
  assert.notEqual(
    normalizeAddress("12 Main St, Olathe, KS"),
    normalizeAddress("12 Main St, Independence, MO"),
  );
});
test("legacy contacts remain candidates and search-only output supplies no verified facts", () => {
  const e = buildEvidence({
    owners: [{ name: "Example", phone: "555", confidence: 1 }],
    pluginData: {
      social: {
        sources: [
          { url: "https://google.com/search?q=example", type: "search" },
        ],
      },
    },
  });
  assert.equal(e[0].status, "candidate");
  assert.equal(e[0].observedAt, null);
  assert.equal(evidenceSummary(e).contactReady, false);
  assert.ok(e.every((f) => f.status !== "verified record"));
});
test("financial assumptions are never recorded payoffs", () => {
  const e = buildEvidence({
    financialData: { mortgageEstimate: 100000, equityEstimate: 200000 },
  });
  assert.equal(e[0].status, "estimate");
  assert.equal(
    e.find((f) => f.label === "Verified current payoff")?.status,
    "unavailable",
  );
  assert.deepEqual(scenario(300000, 100000, 6, 10000, 200000, 5000), {
    sellerNet: 172000,
    investorMargin: 67000,
  });
  assert.equal(scenario(1, 0, 101, 0, 0, 0), null);
});
test("county territory respects states and explicit exclusions", () => {
  assert.equal(inTerritory({ state: "KS", county: "Johnson County" }), true);
  assert.equal(inTerritory({ state: "MO", county: "Johnson" }), false);
  assert.equal(inTerritory({ state: "KS", city: "Olathe" }), true);
  assert.equal(
    inTerritory({ state: "KS", city: "Olathe" }, ["MO:Jackson"]),
    false,
  );
  assert.equal(
    inTerritory({ state: "MO", city: "Kansas City" }, ["MO:Jackson"]),
    false,
  );
});

test("reviewed facts preserve conflicts and only sourced identity reviews establish readiness", () => {
  const base = buildEvidence({
    owners: [{ name: "Owner A", phone: "5550100" }],
  });
  const reviews = [
    {
      id: "v1",
      label: "Owner / representative",
      value: "Owner B",
      status: "verified record" as const,
      source: "https://example.com/deed",
      observedAt: "2026-11-30",
      effectiveAt: null,
    },
  ];
  const merged = combineEvidence(base, reviews);
  assert.equal(
    merged.find((v) => v.value === "Owner A")?.status,
    "conflicting",
  );
  assert.equal(evidenceSummary(merged).contactReady, false);
});

test('contact import rejects ambiguous and conflicting matches',()=>{
 const p={address:'12 Main St #2',city:'Olathe',state:'KS',zip:'66061'};
 const manifest=[{leadId:'a',property:p},{leadId:'b',property:{...p,city:'Independence',state:'MO',zip:'64050'}}];
 assert.equal(matchContactImport(manifest,{property:p})?.leadId,'a');
 assert.equal(matchContactImport(manifest,{leadId:'b',property:p}),null);
 assert.equal(matchContactImport([...manifest,manifest[0]],{property:p}),null);
 assert.equal(matchContactImport(manifest,{property:{...p,zip:''}}),null);
});
