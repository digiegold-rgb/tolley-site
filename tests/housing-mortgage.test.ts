import test from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { mortgageBenchmark } from "../lib/housing-mortgage";
import { MortgageBenchmark } from "../components/housing/mortgage-benchmark";
import { SeasonalAccent } from "../components/housing/seasonal-accent";

const now=Date.parse("2026-12-03T12:00:00Z");
const pulse=(value:unknown,as_of="2026-12-03",prev:unknown=6.31)=>({national:{mortgage_30y:{as_of,value,prev}}});
test("rejects malformed, unbounded and future mortgage observations without inventing a number",()=>{
  for(const invalid of [null,{},pulse(0),pulse(-1),pulse(101),pulse(NaN),pulse("6.25"),pulse(6,"2026-11-31"),pulse(6,"2026-12-04")])
    assert.equal(mortgageBenchmark(invalid,now),null);
  const absent=renderToStaticMarkup(MortgageBenchmark({pulse:null}));
  assert.match(absent,/Unavailable/);
  assert.doesNotMatch(absent,/\d+\.\d+%|Unchanged|Down |Up /);
  assert.match(absent,/Freddie Mac via FRED/);
});
test("computes percentage-point direction and keeps a missing or invalid previous observation unknown",()=>{
  assert.equal(mortgageBenchmark(pulse(6.2),now)?.change,-0.11);
  assert.equal(mortgageBenchmark(pulse(6.49),now)?.change,0.18);
  assert.equal(mortgageBenchmark(pulse(6.31),now)?.change,0);
  for(const prev of [null,0,-1,"6.3",NaN])
    assert.equal(mortgageBenchmark(pulse(6.2,"2026-12-03",prev),now)?.change,null);
});
test("retains as-of date and labels stale observations including when a prior rate exists",()=>{
  assert.equal(mortgageBenchmark(pulse(6,"2026-11-30"),now)?.isStale,false);
  const old=mortgageBenchmark(pulse(6,"2026-11-15"),now);
  assert.equal(old?.isStale,true);
  assert.equal(old.as_of,"2026-11-15");
  const view=renderToStaticMarkup(MortgageBenchmark({pulse:pulse(6,"2000-01-01")}));
  assert.match(view,/over two weeks old/);
  assert.match(view,/January 1, 2000/);
  assert.match(view,/0\.31 percentage points/);
});
test("season decoration follows Kansas City calendar boundaries and stays hidden from assistive technology",()=>{
  for(const [stamp,season] of [["2026-03-01T05:59:59Z","winter"],["2026-03-01T06:00:00Z","spring"],["2026-06-01T12:00:00Z","summer"],["2026-09-01T12:00:00Z","fall"],["2026-12-01T12:00:00Z","winter"]]){
    const markup=renderToStaticMarkup(SeasonalAccent({now:new Date(stamp)}));
    assert.match(markup,new RegExp("housing-season-"+season));
    assert.match(markup,/aria-hidden="true"/);
    assert.doesNotMatch(markup,/forecast|weather/i);
  }
});
