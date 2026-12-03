import assert from "node:assert/strict";
import test from "node:test";
import { bundledCityMarket, cityMarketIsStale, cityMarketSchema, getCityMarket } from "../lib/housing-market";
import { housingAreas } from "../lib/housing-area";

test("each city resolves independently across Missouri and Kansas", ()=>{
  for (const area of housingAreas) {
    const row = getCityMarket(area.name,area.state);
    assert.ok(row?.regionId);
    assert.ok(row.activeListings !== null);
    assert.equal(row.sourceName,"Data Provided by Zillow Group");
  }
  assert.notEqual(getCityMarket("Kansas City","MO")!.regionId,getCityMarket("Kansas City","KS")!.regionId);
  assert.equal(getCityMarket("Lee's Summit","MO")!.city,"Lee's Summit");
  assert.equal(getCityMarket("Austin","TX"),null);
});
test("incomplete or improperly sourced snapshots fail closed",()=>{
  const broken=structuredClone(bundledCityMarket);
  broken.cities[1]=broken.cities[0];
  assert.equal(cityMarketSchema.safeParse(broken).success,false);
  const geographicMismatch=structuredClone(bundledCityMarket);
  geographicMismatch.sources.activeListings.url="https://invalid.test" as typeof geographicMismatch.sources.activeListings.url;
  assert.equal(cityMarketSchema.safeParse(geographicMismatch).success,false);
});
test("measurement period controls stale status even after a recent database refresh",()=>{
  assert.equal(cityMarketIsStale("2026-10-31",Date.parse("2026-12-03T12:00:00Z")),false);
  assert.equal(cityMarketIsStale("2026-10-31",Date.parse("2027-02-01T12:00:00Z")),true);
});
