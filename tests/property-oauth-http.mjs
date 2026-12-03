import assert from 'node:assert/strict';
import {randomBytes,createHash,randomUUID} from 'node:crypto';
import {encode} from 'next-auth/jwt';
import {PrismaClient} from '@prisma/client';
import {chromium} from 'playwright';
import {createServer} from 'node:http';
const base=process.env.PROPERTY_TEST_URL||'http://127.0.0.1:3059';
if(!['http://127.0.0.1:3059','http://localhost:3059'].includes(base)||!process.env.DATABASE_URL?.startsWith('postgresql://postgres@127.0.0.1:55473/'))throw new Error('Local synthetic OAuth test only');
const db=new PrismaClient(),user={id:'property-http-oauth-test',email:'oauth-property@example.invalid'};
const resource='https://www.tolley.io/api/property-mcp';
let callbackHeaders;
const callbackServer=createServer((request,response)=>{callbackHeaders=request.headers;response.setHeader('content-type','text/html');response.end('Assistant callback');});
await new Promise(resolve=>callbackServer.listen(0,'127.0.0.1',resolve));
const browserCallback=`http://127.0.0.1:${callbackServer.address().port}/callback`;
try{
  await db.user.upsert({where:{id:user.id},create:user,update:{sessionVersion:0}});
  const metadata=await(await fetch(base+'/.well-known/oauth-authorization-server')).json();assert.equal(metadata.authorization_endpoint,'https://www.tolley.io/housing/connect');
  const token=await encode({secret:'property-test-auth-only',salt:'authjs.session-token',token:{sub:user.id,email:user.email,authSessionId:randomUUID(),authAt:Math.floor(Date.now()/1000),sv:0,svAt:Math.floor(Date.now()/1000)},maxAge:3600});
  const cookie='authjs.session-token='+token;
  const callback='https://estates.example.com/oauth/callback?app=estates';
  const registered=await fetch(base+'/api/property-oauth/register',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({client_name:"Estates / Grok Bot",redirect_uris:[callback,browserCallback],token_endpoint_auth_method:'none'})});assert.equal(registered.status,201);const client=await registered.json();
  const verifier=randomBytes(32).toString('base64url');
  const query=new URLSearchParams({client_id:client.client_id,redirect_uri:callback,response_type:'code',resource,scope:'properties:read offline_access',code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256',state:'http-test'});
  const unauth=await fetch(base+'/housing/connect?'+query,{redirect:'manual'});assert.equal(unauth.status,303);assert.ok(unauth.headers.get('location').includes('/housing/sign-in?'));
  const blockedUser={id:'property-http-blocked-test',email:'blocked-property@example.invalid'};
  await db.user.upsert({where:{id:blockedUser.id},create:blockedUser,update:{sessionVersion:0}});
  const blockedToken=await encode({secret:'property-test-auth-only',salt:'authjs.session-token',token:{sub:blockedUser.id,email:blockedUser.email,authSessionId:randomUUID(),authAt:Math.floor(Date.now()/1000),sv:0,svAt:Math.floor(Date.now()/1000)},maxAge:3600});
  const blocked=await fetch(base+'/housing/connect?'+query,{headers:{cookie:'authjs.session-token='+blockedToken},redirect:'manual'});assert.equal(blocked.status,403);const recovery=await blocked.text();assert.ok(recovery.includes('Check your Tolley sign-in'));assert.ok(recovery.includes('Sign out and reconnect'));assert.ok(recovery.includes('callbackUrl='));assert.ok(!recovery.includes(user.email));
  const page=await fetch(base+'/housing/connect?'+query,{headers:{cookie},redirect:'manual'});assert.equal(page.status,200);const html=await page.text();assert.ok(html.includes('Connect Estates / Grok Bot'));assert.ok(html.includes('Client name supplied by the connecting app'));assert.ok(html.includes(callback));assert.ok(html.includes('<strong style="overflow-wrap:anywhere">https://estates.example.com</strong>'));assert.ok(html.includes("<summary>Connection details and data terms</summary>"));assert.ok(!html.includes('PROPERTY_AGENT_ACCESS_TOKEN'));
  const consent=html.match(/name="consent" value="([^"]+)"/)[1];
  const post=(origin)=>fetch(base+'/api/property-oauth/authorize',{method:'POST',headers:{cookie,origin,'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({consent,decision:'allow'}),redirect:'manual'});
  assert.equal((await post('https://evil.example')).status,403);
  assert.equal((await post('null')).status,403);
  // A real browser must supply Origin itself: the old no-referrer policy made it
  // null, which a fetch test with a manually supplied Origin could never catch.
  const browser=await chromium.launch({headless:true});let redirected;
  try{
    const context=await browser.newContext();
    await context.addCookies([{name:'authjs.session-token',value:token,url:base}]);
    const browserQuery=new URLSearchParams(query);browserQuery.set('redirect_uri',browserCallback);
    const page=await context.newPage();page.setDefaultTimeout(15000);
    const loaded=await page.goto(base+'/housing/connect?'+browserQuery);
    assert.equal(loaded.status(),200);assert.equal(loaded.headers()['referrer-policy'],'same-origin');
    const [approved]=await Promise.all([page.waitForResponse(r=>r.url()===base+'/api/property-oauth/authorize'&&r.request().method()==='POST'),page.getByRole('button',{name:'Connect read-only property tools'}).click()]);
    assert.equal(approved.request().headers().origin,base);
    assert.equal(approved.status(),303);
    redirected=new URL(approved.headers().location);assert.equal(redirected.searchParams.get('iss'),'https://www.tolley.io');
    await page.waitForURL(url=>url.origin===new URL(browserCallback).origin);
    assert.equal(await page.textContent('body'),'Assistant callback');
    assert.equal(callbackHeaders.referer,undefined);
    await page.goto(base+'/housing/connect?'+browserQuery);
    await Promise.all([page.waitForURL(url=>url.origin===new URL(browserCallback).origin),page.getByRole('button',{name:'Cancel',exact:true}).click()]);
    assert.equal(new URL(page.url()).searchParams.get('error'),'access_denied');
    assert.equal(new URL(page.url()).searchParams.get('state'),'http-test');
  }finally{await browser.close();}
  const exchange=await fetch(base+'/api/property-oauth/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'authorization_code',client_id:client.client_id,redirect_uri:browserCallback,resource,code_verifier:verifier,code:redirected.searchParams.get('code')})});assert.equal(exchange.status,200);const credential=await exchange.json();
  const call=()=>fetch(base+'/api/property-mcp',{method:'POST',headers:{authorization:'Bearer '+credential.access_token,'content-type':'application/json',accept:'application/json, text/event-stream'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'get_property',arguments:{mlsId:'HMSTEST000'}}})});
  const answer=await call();assert.equal(answer.status,200);const propertyResult=JSON.parse((await answer.json()).result.content[0].text);assert.equal(propertyResult.outcome,'matched');assert.equal(propertyResult.contact.callUrl,'tel:+19132833826');assert.equal(propertyResult.contact.inquiryUrl,'https://www.tolley.io/housing#ask');
  const revoked=await fetch(base+'/api/property-oauth/revoke',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({token:credential.refresh_token,client_id:client.client_id})});assert.equal(revoked.status,200);assert.equal((await call()).status,401);
  console.log('PASS HTTP/browser: registration, login, approval and cancellation callbacks, no cross-origin referrer, null/foreign Origin rejection, PKCE, MCP lookup and revocation');
}finally{await new Promise(resolve=>callbackServer.close(resolve));await db.user.deleteMany({where:{id:{in:[user.id,'property-http-blocked-test']}}});await db.$disconnect();}
