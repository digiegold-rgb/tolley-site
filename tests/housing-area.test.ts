import assert from "node:assert/strict";
import test from "node:test";
import { areaSearchLink, chooseHousingArea, housingAreas } from "../lib/housing-area";

test("explicit and saved area choices override a network estimate", () => {
  const network = { city: "Kansas%20City", country: "US", region: "KS" };
  assert.deepEqual(chooseHousingArea({ ...network, requested: "liberty", saved: "gladstone" }), { area: housingAreas.find(a=>a.id==="liberty"), reason:"link" });
  assert.equal(chooseHousingArea({ ...network, saved:"gladstone" }).reason,"saved");
  assert.equal(chooseHousingArea({ ...network, requested:["liberty"], saved:"bad" }).area.id,"kansas-city-ks");
});

test("city/state matching is bounded and never substitutes a distant namesake", () => {
  assert.equal(chooseHousingArea({ city:"Kansas City", country:"US", region:"MO" }).area.id,"kansas-city-mo");
  assert.equal(chooseHousingArea({ city:"Lee%27s%20Summit", country:"US", region:"MO" }).area.id,"lees-summit");
  for (const value of [{city:"Independence",country:"US",region:"OR"},{city:"Liberty",country:"CA",region:"MO"},{city:"%E0%A4%A",country:"US",region:"MO"},{city:"Paris",country:"US",region:"MO"},{}]) {
    assert.equal(chooseHousingArea(value).reason,"default");
  }
});

test("each shared area has a unique ID, finite local reference point and state-filtered search", () => {
  assert.equal(new Set(housingAreas.map(a=>a.id)).size,housingAreas.length);
  for (const area of housingAreas) {
    assert.ok(area.latitude>38 && area.latitude<40 && area.longitude>-96 && area.longitude<-93);
    const params=new URL(areaSearchLink(area),"https://www.tolley.io").searchParams;
    assert.equal(params.get("state"),area.state);
    assert.equal(params.get("query"),area.name);
  }
});
