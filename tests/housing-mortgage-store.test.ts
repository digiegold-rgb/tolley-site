import assert from "node:assert/strict";
import test from "node:test";
import { loadMortgagePulse, parseFredMortgageCsv } from "../lib/housing-mortgage-store";

const header = "observation_date,MORTGAGE30US";
const now = Date.parse("2026-12-03T08:00:00Z");
const saved = {national:{mortgage_30y:{as_of:"2020-01-16",value:3.65,prev:3.64}}};

test("FRED parser handles reversed rows, holidays, missing and future readings",()=>{
  const lines = [header,"2026-12-10,5.00","2026-11-25,7.21","2026-11-19,7.28","2026-12-03,.","2026-11-25,7.21"];
  assert.deepEqual(parseFredMortgageCsv("\uFEFF"+lines.join("\r\n"),now),{as_of:"2026-11-25",value:7.21,prev:7.28});
  assert.deepEqual(parseFredMortgageCsv(header+"\n2026-11-25,7.21",now),{as_of:"2026-11-25",value:7.21,prev:null});
});
test("wrong series, malformed dates and untrusted numeric forms fail closed",()=>{
  for(const body of ["DATE,OTHER\n2026-11-25,7.21",...[ "2026-02-30,7.00","2026-11-25,NaN","2026-11-25,1e1",
    "2026-11-25,0","2026-11-25,101","2026-11-25,7,x","2026-11-25,7.1\n2026-11-25,7.2" ].map(s=>header+"\n"+s)]) {
    assert.equal(parseFredMortgageCsv(body,now),null);
  }
});
test("browser-facing shape keeps newer dated evidence and falls back on provider failure",async t=>{
  const responses = [
    new Response(header+"\n2020-01-02,3.72\n2020-01-09,3.64"),
    new Response(header+"\n2020-01-16,3.65\n2020-01-23,3.60"),
    new Response(header+"\n2020-01-16,3.65"), new Response("limited",{status:429}),
    new Response("x".repeat(9000)),new Response("invalid"),
  ];
  const read = t.mock.method(globalThis,"fetch",async (url:URL,options:RequestInit & {next:{revalidate:number}})=>{
    assert.equal(url.origin,"https://fred.stlouisfed.org");
    assert.equal(url.searchParams.get("id"),"MORTGAGE30US");
    assert.equal(options.next.revalidate,3600);
    assert.ok(options.signal);
    return responses.shift()!;
  });
  assert.deepEqual(await loadMortgagePulse(saved),saved);
  assert.deepEqual((await loadMortgagePulse(saved))?.national.mortgage_30y,{as_of:"2020-01-23",value:3.60,prev:3.65});
  assert.deepEqual(await loadMortgagePulse(saved),saved);
  assert.deepEqual(await loadMortgagePulse(Promise.resolve(saved)),saved);
  assert.deepEqual(await loadMortgagePulse(saved),saved);
  assert.equal(await loadMortgagePulse(Promise.reject(new Error("pulse offline"))),null);
  assert.equal(read.mock.callCount(),6);
});
