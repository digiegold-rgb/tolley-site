import assert from "node:assert/strict";
import {createHash,randomUUID,scryptSync} from "node:crypto";
import {createServer} from "node:net";
import {PrismaClient} from "@prisma/client";
import {chromium} from "playwright";

const base="http://localhost:3059";
const database="postgresql://postgres@127.0.0.1:55473/postgres";
if(process.env.DATABASE_URL!==database || process.env.HOUSING_TEST_LOOPBACK_SMTP!=="1") throw new Error("Disposable housing server with loopback SMTP on 25359 required");
// In-memory SMTP fixture. Accept local socket connections and never send or forward mail.
const letters=[];
const smtp=createServer(socket=>{
  let buffer="",data=false,mail="";
  socket.setEncoding("utf8");
  socket.write("220 localhost synthetic test\r\n");
  socket.on("data",chunk=>{
    buffer+=chunk;
    let end;
    while((end=buffer.indexOf("\r\n"))!==-1){
      const line=buffer.slice(0,end);buffer=buffer.slice(end+2);
      if(data){
        if(line==="."){letters.push(mail);data=false;socket.write("250 stored locally\r\n");}
        else mail+=line+"\r\n";
      } else if(/^EHLO/i.test(line))socket.write("250-localhost\r\n250 AUTH PLAIN\r\n");
      else if(/^AUTH /i.test(line))socket.write("235 accepted\r\n");
      else if(line==="DATA"){mail="";data=true;socket.write("354 continue\r\n");}
      else if(line==="QUIT"){socket.end("221 goodbye\r\n");}
      else socket.write("250 accepted\r\n");
    }
  });
});
await new Promise((resolve,reject)=>smtp.once("error",reject).listen(25359,"127.0.0.1",resolve));
const db=new PrismaClient(),browser=await chromium.launch();
const names=Array.from({length:4},()=>randomUUID()+"@example.invalid");
const [fresh,existing,blocked,expired]=names;
const passwordHash="seed:"+scryptSync("fixture-only","seed",64).toString("hex");
let blockedKey,clientKey;
function sessionCookieLoginToken(email,rawToken,callbackUrl){
  return base+"/api/auth/callback/email?"+new URLSearchParams({email,token:rawToken,callbackUrl});
}
async function emailedLink(page,email,callback){
  const before=letters.length;
  await page.goto(base+"/housing/sign-in?"+new URLSearchParams({callbackUrl:callback}));
  await page.getByLabel("Your email address").fill(email);
  await page.getByRole("button",{name:"Email me a sign-in link"}).click();
  await page.getByRole("heading",{name:"Check your inbox"}).waitFor();
  assert.equal(letters.length,before+1);
  const letter=letters.at(-1).replace(/=\r\n/g,"").replaceAll("=3D","=");
  const link=letter.match(/http:\/\/localhost:3059\/api\/auth\/callback\/email\?[^\s<"]+/)?.[0];
  assert.ok(link,"Email includes a sign-in link");
  const url=new URL(link.replaceAll("&amp;","&"));
  assert.equal(url.searchParams.get("email"),email);
  assert.equal(new URL(url.searchParams.get("callbackUrl"),base).pathname+new URL(url.searchParams.get("callbackUrl"),base).search,callback);
  return url.toString();
}
try {
  const seed=await db.user.create({data:{email:existing,credentialAuth:{create:{passwordHash}}}});
  const denied=await db.user.create({data:{email:blocked}});
  blockedKey="account-block:"+createHash("sha256").update(denied.id).digest("hex");
  await db.propertyOAuthRecord.create({data:{id:blockedKey,kind:"account-block",expiresAt:new Date(Date.now()+3600000),payload:{blocked:true}}});
  const client=await fetch(base+"/api/property-oauth/register",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({client_name:"Synthetic assistant",redirect_uris:["https://example.com/callback"],token_endpoint_auth_method:"none"})});
  assert.equal(client.status,201);
  const {client_id}=await client.json();
  clientKey="client:"+createHash("sha256").update(client_id).digest("hex");
  const callback="/housing/connect?"+new URLSearchParams({client_id,redirect_uri:"https://example.com/callback",response_type:"code",resource:"https://www.tolley.io/api/property-mcp",scope:"properties:read",code_challenge:"x".repeat(43),code_challenge_method:"S256",state:"opaque = & state"});
  const context=await browser.newContext();
  await context.route("**/*",route=>new URL(route.request().url()).origin===base ? route.continue() : route.abort());
  const page=await context.newPage();page.setDefaultTimeout(90000);
  async function consent(email,link){
    const response=await page.goto(link);assert.equal(response.status(),200);
    await page.getByRole("button",{name:"Connect read-only property tools"}).waitFor();
    assert.match(await page.locator("body").innerText(),new RegExp(email.replaceAll(".","\\.")));
    assert.equal(new URL(page.url()).searchParams.get("state"),"opaque = & state");
  }
  await consent(fresh,await emailedLink(page,fresh,callback));
  assert.ok((await db.user.findUnique({where:{email:fresh}})).emailVerified);
  const passwordContext=await browser.newContext();
  async function passwordLogin() {
    const {csrfToken}=await (await passwordContext.request.get(base+"/api/auth/csrf")).json();
    return passwordContext.request.post(base+"/api/auth/callback/credentials",{maxRedirects:0,form:{csrfToken,email:existing,password:"fixture-only",callbackUrl:base}});
  }
  assert.equal(new URL((await passwordLogin()).headers().location).pathname,"/");
  assert.equal((await passwordContext.request.get(base+callback,{maxRedirects:0})).status(),403);
  const first=await emailedLink(page,existing,callback),second=await emailedLink(page,existing,callback);
  const secondContext=await browser.newContext();
  const alternate=await secondContext.newPage();
  await Promise.all([consent(existing,first),alternate.goto(second)]);
  await alternate.getByRole("button",{name:"Connect read-only property tools"}).waitFor();
  const updated=await db.user.findUnique({where:{id:seed.id},include:{credentialAuth:true}});
  assert.equal(updated.sessionVersion,1);assert.notEqual(updated.credentialAuth.passwordHash,passwordHash);
  const oldSession=await passwordContext.request.get(base+callback,{maxRedirects:0});
  assert.ok([303,403].includes(oldSession.status()));assert.doesNotMatch(await oldSession.text(),/Connect read-only property tools/);
  assert.match((await passwordLogin()).headers().location,/error=CredentialsSignin/);
  await db.credentialAuth.update({where:{userId:seed.id},data:{passwordHash}});
  await consent(existing,await emailedLink(page,existing,callback));
  const verified=await db.user.findUnique({where:{id:seed.id},include:{credentialAuth:true}});
  assert.equal(verified.sessionVersion,1);assert.equal(verified.credentialAuth.passwordHash,passwordHash);
  const deniedResponse=await page.goto(await emailedLink(page,blocked,callback));
  assert.equal(deniedResponse.status(),403);assert.equal(await page.getByRole("button",{name:"Connect read-only property tools"}).count(),0);
  const raw=randomUUID();
  await db.verificationToken.create({data:{identifier:expired,token:createHash("sha256").update(raw+"property-test-auth-only").digest("hex"),expires:new Date(Date.now()-1000)}});
  await page.goto(sessionCookieLoginToken(expired,raw,callback));
  assert.equal(await db.user.findUnique({where:{email:expired}}),null);
  assert.equal(await page.getByRole("button",{name:"Connect read-only property tools"}).count(),0);
  console.log("PASS browser inbox sign-in, preserved assistant state, explicit consent, new and existing verification, concurrent first verification, existing password-session rotation, switched identity, blocked and expired links");
} finally {
  await browser.close();await new Promise(resolve=>smtp.close(resolve));
  await db.verificationToken.deleteMany({where:{identifier:{in:names}}});
  await db.propertyOAuthRecord.deleteMany({where:{id:{in:[blockedKey,clientKey].filter(Boolean)}}});
  await db.user.deleteMany({where:{email:{in:names}}});await db.$disconnect();
}
