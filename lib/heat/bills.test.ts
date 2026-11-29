import test from "node:test";
import assert from "node:assert/strict";
import { billSchema, calibration, compareBill, dayCount, daysInMonth, makeForecast, type GasBill, type GasDay } from "./bills";
const now = new Date("2026-11-29T18:00:00Z");
const days: GasDay[] = Array.from({length:28},(_,i)=>({date:`2026-11-${String(i+1).padStart(2,"0")}`,coverage:24,low:4,high:6}));
const bill: GasBill = {id:"bill",start:"2026-11-01",end:"2026-11-28",amount:200,usage:120,unit:"CCF",fileName:"bill.pdf",createdAt:now.toISOString()};
test("monthly guess excludes today, scales coverage and records assumptions",()=>{
  const f=makeForecast([...days,{date:"2026-11-29",coverage:24,low:900,high:1000}],[],now)!;
  assert.equal(f.guess,185); assert.equal(f.sampleDays,14); assert.equal(f.allowance,35);
  assert.equal(f.sampleTo,"2026-11-28"); assert.equal(f.low,110);assert.equal(f.high,294);
  assert.equal(makeForecast(days.map(d=>({...d,coverage:12})),[],now),null);
  assert.equal(makeForecast(days.slice(0,10),[],now),null);
  assert.equal(makeForecast(days.slice(0,2),[],now),null);
  assert.equal(makeForecast(days.map(d=>({...d,coverage:18})),[],now)?.heating,200);
});
test("calendar arithmetic is independent of DST, including leap months",()=>{
  assert.equal(daysInMonth("2028-02"),29);assert.equal(daysInMonth("2026-11"),30);
  assert.equal(dayCount("2026-10-25","2026-11-24"),31);
  assert.equal(billSchema.safeParse({...bill,start:"2026-02-30"}).success,false);
  assert.equal(billSchema.safeParse({...bill,end:"2026-10-01"}).success,false);
  assert.equal(billSchema.safeParse({...bill,amount:Infinity}).success,false);
  assert.equal(billSchema.safeParse({...bill,start:"2025-01-01"}).success,false);
});
test("billing-period scoring requires all months and an estimate saved before the bill ended",()=>{
  const f=makeForecast(days,[],now)!;
  assert.equal(compareBill(bill,[f]),null,"no retrospective score");
  const advance={...f,createdAt:"2026-11-01T07:00:00Z"};
  const c=compareBill(bill,[advance])!;
  assert.equal(c.guess,172.67);assert.equal(c.error,27.33);assert.equal(c.late,false);
  assert.equal(compareBill({...bill,start:"2026-10-25"},[advance]),null);
  assert.equal(compareBill(bill,[{...advance,createdAt:"2026-11-15T18:00:00Z"}])?.late,true);
  const oct={...advance,month:"2026-10",guess:310,createdAt:"2026-10-01T18:00:00Z"};
  const cross=compareBill({...bill,start:"2026-10-25",end:"2026-11-24"},[oct,advance])!;
  assert.equal(cross.guess,218);assert.equal(cross.late,true);
  assert.equal(compareBill({...bill,amount:0},[advance])?.percent,null);
});
test("learning needs matching coverage; ignores future, duplicate and overlapping bills",()=>{
  assert.equal(calibration(days.slice(0,10),[bill],now).bills,0);
  assert.equal(calibration(days,[{...bill,end:"2026-11-30"}],now).bills,0);
  assert.equal(calibration(days,[{...bill,createdAt:"2026-12-01T00:00:00Z"}],now).bills,0);
  const c=calibration(days,[bill,{...bill,id:"duplicate"}],now);
  assert.equal(c.bills,1);assert.equal(c.factor,1.1);
  assert.equal(calibration(days,[{...bill,amount:9999}],now).factor,1.5);
  assert.equal(calibration(days,[{...bill,amount:40}],now).factor,.75);
  assert.equal(calibration(days,[{...bill,amount:0}],now).bills,0);
  const frozen=makeForecast(days,[],now)!;
  const updated=makeForecast(days,[bill],now)!;
  assert.equal(frozen.guess,185); assert.equal(updated.guess,200);
});
