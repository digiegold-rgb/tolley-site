import assert from 'node:assert/strict';
import {randomBytes,createHash,randomUUID} from 'node:crypto';
import {encode} from 'next-auth/jwt';
import {PrismaClient} from '@prisma/client';
const base=process.env.PROPERTY_TEST_URL||'http://127.0.0.1:3059';
if(!base.startsWith('http://127.0.0.1:')||!process.env.DATABASE_URL?.startsWith('postgresql://postgres@127.0.0.1:55473/'))throw new Error('Local synthetic OAuth test only');
const db=new PrismaClient(),user={id:'property-http-oauth-test',email:'oauth-property@example.invalid'};
const resource='https://www.tolley.io/api/property-mcp';
try{
  await db.user.upsert({where:{id:user.id},create:user,update:{sessionVersion:0}});
  const metadata=await(await fetch(base+'/.well-known/oauth-authorization-server')).json();assert.equal(metadata.authorization_endpoint,'https://www.tolley.io/housing/connect');
  const token=await encode({secret:'property-test-auth-only',salt:'authjs.session-token',token:{sub:user.id,email:user.email,authSessionId:randomUUID(),authAt:Math.floor(Date.now()/1000),sv:0,svAt:Math.floor(Date.now()/1000)},maxAge:3600});
  const cookie='authjs.session-token='+token;
  const callback='https://chatgpt.com/connector_platform_oauth_redirect';
  const registered=await fetch(base+'/api/property-oauth/register',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({redirect_uris:[callback],token_endpoint_auth_method:'none'})});assert.equal(registered.status,201);const client=await registered.json();
  const verifier=randomBytes(32).toString('base64url');
  const query=new URLSearchParams({client_id:client.client_id,redirect_uri:callback,response_type:'code',resource,scope:'properties:read offline_access',code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256',state:'http-test'});
  const unauth=await fetch(base+'/housing/connect?'+query,{redirect:'manual'});assert.equal(unauth.status,303);assert.ok(unauth.headers.get('location').includes('/login?'));
  const page=await fetch(base+'/housing/connect?'+query,{headers:{cookie},redirect:'manual'});assert.equal(page.status,200);const html=await page.text();assert.ok(html.includes('Connect ChatGPT'));assert.ok(!html.includes('PROPERTY_AGENT_ACCESS_TOKEN'));
  const consent=html.match(/name="consent" value="([^"]+)"/)[1];
  const post=(origin)=>fetch(base+'/api/property-oauth/authorize',{method:'POST',headers:{cookie,origin,'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({consent,decision:'allow'}),redirect:'manual'});
  assert.equal((await post('https://evil.example')).status,403);
  const approved=await post(base);assert.equal(approved.status,303,await approved.clone().text());const redirected=new URL(approved.headers.get('location'));assert.equal(redirected.searchParams.get('iss'),'https://www.tolley.io');
  const exchange=await fetch(base+'/api/property-oauth/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'authorization_code',client_id:client.client_id,redirect_uri:callback,resource,code_verifier:verifier,code:redirected.searchParams.get('code')})});assert.equal(exchange.status,200);const credential=await exchange.json();
  const call=()=>fetch(base+'/api/property-mcp',{method:'POST',headers:{authorization:'Bearer '+credential.access_token,'content-type':'application/json',accept:'application/json, text/event-stream'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'get_property',arguments:{mlsId:'HMSTEST000'}}})});
  const answer=await call();assert.equal(answer.status,200);assert.equal(JSON.parse((await answer.json()).result.content[0].text).outcome,'matched');
  const revoked=await fetch(base+'/api/property-oauth/revoke',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({token:credential.refresh_token,client_id:client.client_id})});assert.equal(revoked.status,200);assert.equal((await call()).status,401);
  console.log('PASS HTTP: metadata, dynamic registration, login redirect, real session consent page, CSRF rejection, PKCE exchange, OAuth-authenticated MCP lookup and revocation');
}finally{await db.user.deleteMany({where:{id:user.id}});await db.$disconnect();}
