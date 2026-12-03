import assert from "node:assert/strict";
import {readFile,writeFile,mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {execFileSync} from "node:child_process";
import {PrismaClient} from "@prisma/client";
import {propertyFixture} from "./fixtures/public-property";
import {searchPublicProperties,getPublicProperty} from "../lib/property-store";
import {GET as propertyGet} from "../app/api/housing/property/route";
import {POST as mcpPost} from "../app/api/property-mcp/route";
import {prisma} from "../lib/prisma";
async function main(){
if(!process.env.DATABASE_URL?.startsWith("postgresql://postgres@127.0.0.1:55473/"))throw new Error("Dedicated property test DB required");
const db=new PrismaClient(); const dir=await mkdtemp(join(tmpdir(),"property-test-"));
const snapshot=join(dir,"snapshot.json");
const token="property-test-only-credential-0123456789";
process.env.PROPERTY_PUBLIC_ENABLED="1";process.env.PROPERTY_AI_ENABLED="1";process.env.PROPERTY_AGENT_ACCESS_TOKEN=token;
async function publish(properties:unknown[],date=new Date().toISOString()){
  await writeFile(snapshot,JSON.stringify({schemaVersion:1,sourceCheckedAt:date,properties}),{mode:0o600});
  execFileSync(process.execPath,["--import","tsx","ops/spark/publish-public-properties.ts",snapshot],{env:{...process.env,PROPERTY_PUBLISH_ENABLED:"1"},stdio:"pipe"});
}
try{
  await db.$executeRawUnsafe('DROP TABLE IF EXISTS "PublicProperty", "PublicPropertyFeed"');
  const sql=await readFile("prisma/migrations/20261203020000_public_property_feed/migration.sql","utf8");
  for(const statement of sql.split(";").filter(s=>s.trim()))await db.$executeRawUnsafe(statement);
  await db.$executeRawUnsafe('CREATE TABLE IF NOT EXISTS "RateLimitBucket" (key TEXT PRIMARY KEY,"windowStart" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,count INTEGER NOT NULL DEFAULT 0)');
  const rows=Array.from({length:24},(_,i)=>propertyFixture({ListingId:`HMSTEST${String(i).padStart(3,"0")}`,StreetNumber:String(100+i)}));
  rows.push(propertyFixture({ListingId:"HMSTESTAMB",City:"Liberty"}),propertyFixture({ListingId:"HMSTESTHIDDEN",InternetAddressDisplayYN:false}));
  await publish(rows);
  const result=await searchPublicProperties({city:"Independence"});assert.equal(result.properties.length,20);assert.equal(result.moreMatches,true);
  assert.ok(!JSON.stringify(result).includes("SECRET"));
  assert.equal((await getPublicProperty({address:"100 Example Lane"})).outcome,"ambiguous");
  assert.equal((await getPublicProperty({address:"100 Example Lane",city:"Liberty"})).properties[0].mlsId,"HMSTESTAMB");
  assert.equal((await getPublicProperty({mlsId:"HMSTESTHIDDEN"})).outcome,"not_available");
  await assert.rejects(()=>searchPublicProperties({city:"Independence",maxPrice:1,minPrice:10}));
  assert.equal((await propertyGet(new Request("http://localhost/api/housing/property?mlsId=HMSTEST000"))).status,401);
  process.env.PROPERTY_AI_ENABLED="0";
  assert.equal((await propertyGet(new Request("http://localhost/api/housing/property?mlsId=HMSTEST000",{headers:{authorization:`Bearer ${token}`}}))).status,503);
  process.env.PROPERTY_AI_ENABLED="1";
  const response=await propertyGet(new Request("http://localhost/api/housing/property?mlsId=HMSTEST000",{headers:{authorization:`Bearer ${token}`}}));assert.equal(response.status,200);assert.match(response.headers.get("cache-control")||"",/no-store/);
  const rpc=async(method:string,params:unknown)=>{
    const r=await mcpPost(new Request("http://localhost/api/property-mcp",{method:"POST",headers:{authorization:`Bearer ${token}`,"content-type":"application/json",accept:"application/json, text/event-stream"},body:JSON.stringify({jsonrpc:"2.0",id:1,method,params})}));assert.equal(r.status,200);return r.json();
  };
  assert.ok((await rpc("initialize",{protocolVersion:"2025-03-26",capabilities:{},clientInfo:{name:"property-test",version:"1"}})).result.serverInfo);
  const tools=await rpc("tools/list",{});assert.deepEqual(tools.result.tools.map((x:{name:string})=>x.name).sort(),["compare_property","get_property","search_properties"]);
  const answer=await rpc("tools/call",{name:"get_property",arguments:{mlsId:"HMSTEST000"}});assert.equal(JSON.parse(answer.result.content[0].text).outcome,"matched");
  const comparison=await rpc("tools/call",{name:"compare_property",arguments:{mlsId:"HMSTEST000",destinations:["Kansas City Union Station"]}});
  const scenario=JSON.parse(comparison.result.content[0].text).comparison;
  assert.equal(scenario.kind,"editable_scenario_not_a_quote");assert.equal(scenario.travel[0].minutes,null);assert.equal(scenario.additionalMonthlyCosts.utilities,null);
  assert.ok(scenario.travel[0].directionsUrl.startsWith("https://www.google.com/maps/dir/"));
  await publish([propertyFixture({ListingId:"HMSTEST000",MlgCanView:false})]);
  assert.equal((await getPublicProperty({mlsId:"HMSTEST000"})).outcome,"not_available");
  assert.equal((await db.$queryRaw<Array<{count:bigint}>>`SELECT COUNT(*) FROM "PublicProperty"`)[0].count,0n);
  await publish(rows);
  await db.$executeRaw`UPDATE "PublicPropertyFeed" SET "checkedAt"=NOW()-INTERVAL '31 minutes'`;
  await assert.rejects(()=>searchPublicProperties({city:"Independence"}),/property_feed_unavailable/);
  await publish(rows);
  await assert.rejects(()=>publish([rows[0],rows[0]]));
  await db.$executeRawUnsafe('ALTER TABLE "PublicProperty" ADD CONSTRAINT test_price_ceiling CHECK(price<1000000)');
  await assert.rejects(()=>publish([propertyFixture({ListPrice:2000000})]));
  await db.$executeRawUnsafe('ALTER TABLE "PublicProperty" DROP CONSTRAINT test_price_ceiling');
  assert.equal((await searchPublicProperties({city:"Independence"})).properties.length,20);
  console.log("PASS: publication, boundaries, ambiguous lookup, stale rejection, removal, failed-publication preservation, HTTP auth, and actual MCP handshake/tools/call");
}finally{await db.$disconnect();await prisma.$disconnect();await rm(dir,{recursive:true,force:true});}
}
main().catch(err=>{console.error(err);process.exitCode=1;});
