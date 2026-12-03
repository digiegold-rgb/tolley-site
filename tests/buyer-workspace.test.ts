import assert from "node:assert/strict";
import test from "node:test";
import { workspaceWrite, directions, estimateInputs } from "../lib/buyer-workspace";
import { calculateMortgage } from "../lib/mortgage-calculator";

const home={mlsId:"HMS123",costs:{hoa:150}};
const request={acceptedSharing:true,revision:0,settings:{homes:[home],destinations:["An address I chose"]}};
test("requires explicit consent, accepts only known fields and rejects identity selectors",()=>{
  assert.ok(workspaceWrite.safeParse(request).success);
  for (const input of [{...request,userId:"other"},{...request,acceptedSharing:false},{...request,acceptedSharing:undefined},{...request,revision:-1}])
    assert.equal(workspaceWrite.safeParse(input).success,false);
});
test("bounds homes, destinations and numerical overrides",()=>{
  for (const settings of [
    {...request.settings,homes:[home,home]}, {...request.settings,homes:[1,2,3,4].map(n=>({...home,mlsId:"HMS"+n}))},
    {...request.settings,homes:[{...home,costs:{hoa:-3}}]}, {...request.settings,homes:[{...home,costs:{unknown:50}}]},
    {...request.settings,destinations:["x".repeat(161)]}, {...request.settings,destinations:Array(5).fill("Place")},
  ]) assert.equal(workspaceWrite.safeParse({...request,settings}).success,false);
});
test("uses sourced price and editable costs in existing calculator",()=>{
  const a=estimateInputs(420000,{}), b=estimateInputs(420000,{hoa:150});
  assert.equal(a.price,420000);assert.equal(calculateMortgage(b).monthly-calculateMortgage(a).monthly,150);
  assert.equal(estimateInputs(420000,{price:410000}).price,410000);
});
test("encodes buyer-specified directions without adding other parameters",()=>{
  const url=new URL(directions("15 A & B","User place & mode=walk"));assert.equal(url.hostname,"www.google.com");
  assert.equal(url.searchParams.get("destination"),"User place & mode=walk");assert.equal(url.searchParams.get("travelmode"),"driving");
});
test("honors return trip mode and rejects invalid saved times",()=>{
  const route={mode:"transit",direction:"return",timing:"arrive",time:"08:30"} as const;
  const url=new URL(directions("Home","Chosen place",route));
  assert.equal(url.searchParams.get("origin"),"Chosen place");
  assert.equal(url.searchParams.get("destination"),"Home");
  assert.equal(url.searchParams.get("travelmode"),"transit");
  assert.equal(workspaceWrite.safeParse({...request,settings:{...request.settings,route}}).success,true);
  assert.equal(workspaceWrite.safeParse({...request,settings:{...request.settings,route:{...route,time:"25:00"}}}).success,false);
});

import { meteredRouteEstimate } from "../lib/buyer-route";
test("refuses unreserved or multi-element routes before calling a provider",async()=>{
  const options={address:"Home",destination:"Chosen place",route:{mode:"driving",direction:"outbound",timing:"leave"} as const,key:"fixture",operationId:"fixture"};
  const never=()=>{throw new Error("Unexpected request");};
  assert.equal(await meteredRouteEstimate(options,async()=>false,never),null);
  assert.equal(await meteredRouteEstimate({...options,destination:"A|B"},never,never),null);
});
test("returns timestamped provider values and honors route direction and transit arrival",async()=>{
  const epoch=1800000000;
  const result=await meteredRouteEstimate({address:"Home",destination:"Chosen",route:{mode:"transit",direction:"return",timing:"arrive",time:"08:30"},scheduledEpoch:epoch,key:"fixture",operationId:"fixture"},
    async(s,id,cents)=>{assert.deepEqual([s,id,cents],["google-distance-matrix","fixture",5]);return true;},
    async(url,init)=>{
      const query=new URL(String(url)).searchParams;
      assert.deepEqual([query.get("origins"),query.get("destinations"),query.get("arrival_time"),query.get("mode")],["Chosen","Home",String(epoch),"transit"]);
      assert.equal(init?.cache,"no-store");
      return Response.json({status:"OK",rows:[{elements:[{status:"OK",distance:{value:1609.344},duration:{value:600}}]}]});
    });
  assert.equal(result?.miles,1);assert.equal(result.minutes,10);assert.ok(Date.parse(result.checkedAt));
});
