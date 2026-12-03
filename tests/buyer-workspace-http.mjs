import { createOwnerSession } from "./helpers/owner-session.mjs";
import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import { encode } from "next-auth/jwt";
import { PrismaClient } from "@prisma/client";

const base=process.env.PROPERTY_TEST_URL || "http://127.0.0.1:3059";
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(base) || !process.env.DATABASE_URL?.startsWith("postgresql://postgres@127.0.0.1:55473/")) throw new Error("Disposable local property DB required");
const db=new PrismaClient();
const users=[];
const secret="property-test-auth-only";
async function createUser(verified=true,email) {
  const id="buyer-http-"+randomUUID();
  const user=await db.user.create({data:{id,email:email || id+"@example.invalid",emailVerified:verified ? new Date() : null}});
  users.push(id);
  const sessionId=randomUUID(),now=Math.floor(Date.now()/1000);
  const jwt=await encode({secret,salt:"authjs.session-token",token:{sub:id,email:user.email,authSessionId:sessionId,authAt:now,sv:0,svAt:now},maxAge:3600});
  return {id,sessionId,cookie:"authjs.session-token="+jwt};
}
function request(user,method="GET",body,origin=base,path="/api/housing/workspace") {
  return fetch(base+path,{method,redirect:"manual",headers:{...(user?{cookie:user.cookie}:{}),origin,"content-type":"application/json"},body:body && JSON.stringify(body)});
}
async function status(res,expected) {assert.equal(res.status,expected,await res.clone().text().then(t=>t.slice(0,180)));return res.json();}
const payload={revision:0,acceptedSharing:true,settings:{homes:[{mlsId:"HMS123",costs:{hoa:30}}],destinations:["Synthetic destination"]}};
try {
  const [a,b,c]=await Promise.all([createUser(),createUser(),createUser(false)]);
  await status(await request(),401);
  await status(await request(c),401);
  await status(await request(a,"PUT",payload,"https://foreign.invalid"),403);
  await status(await request(a,"PUT",{...payload,userId:b.id}),400);
  await status(await request(a,"PUT",{...payload,acceptedSharing:false}),400);
  const first=await status(await request(a,"PUT",payload),200);
  assert.equal((await status(await request(b,"GET",undefined,base,"/api/housing/workspace?userId="+a.id),200)).settings.destinations.length,0);
  assert.equal((await status(await request(a),200)).settings.destinations[0],"Synthetic destination");
  const concurrent=await Promise.all([1,2].map(()=>request(a,"PUT",{...payload,revision:first.revision})));
  assert.deepEqual(concurrent.map(r=>r.status).sort(),[200,409]);
  const {revision}=await (concurrent.find(r=>r.ok)).json();
  await status(await request(b,"DELETE",{revision}),409);
  const hq=await request(b,"GET",undefined,base,"/hq/housing-workspaces");assert.ok(!((await hq.text()).includes("Synthetic destination")));
  await status(await request(a,"DELETE",{revision}),200);
  const replacement=await status(await request(a,"PUT",payload),200);
  assert.notEqual(replacement.revision,first.revision);
  await status(await request(a,"PUT",{...payload,revision:first.revision}),409);
  const blockId="account-block:"+createHash("sha256").update(b.id).digest("hex");
  await db.propertyOAuthRecord.create({data:{id:blockId,kind:"account-block",expiresAt:new Date(Date.now()+60000),payload:{blocked:true}}});
  try {await status(await request(b),401);} finally {await db.propertyOAuthRecord.delete({where:{id:blockId}});}
  await db.userMfa.create({data:{userId:a.id,totpSecret:"synthetic",verified:true}});
  await status(await request(a),401);
  if (process.env.BUYER_TEST_SKIP_OWNER!=="1") {
    const owner=await createOwnerSession(db,base.replace("127.0.0.1","localhost"));
    try {
      const report=await request(owner,"GET",undefined,base,"/hq/housing-workspaces");
      assert.equal(report.status,200);assert.match(await report.text(),/Synthetic destination/);
    } finally {await owner.cleanup();}
  }
  console.log("PASS buyer HTTP isolation, consent, origin, revisions, delete, blocked and MFA identities"+(process.env.BUYER_TEST_SKIP_OWNER!=="1"?", owner shared read":""));
} finally {await db.user.deleteMany({where:{id:{in:users}}});await db.$disconnect();}
