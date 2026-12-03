import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { isIP } from "node:net";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { propertyAgentsEnabled } from "@/lib/property-store";

export const OAUTH_ISSUER = "https://www.tolley.io";
export const PROPERTY_RESOURCE = OAUTH_ISSUER + "/api/property-mcp";
export const PROPERTY_SCOPE = "properties:read";
export const OAUTH_HEADERS = {"Cache-Control":"no-store","Pragma":"no-cache","X-Robots-Tag":"noindex, noarchive","Referrer-Policy":"no-referrer"};
type DB = Prisma.TransactionClient;
type RecordRow = {payload:unknown};
export class OAuthError extends Error {
  constructor(public error:string,public status=400){super(error);}
}
const hash=(s:string)=>createHash("sha256").update(s).digest("hex");
const secret=()=>randomBytes(32).toString("base64url");
const key=(kind:string,token:string)=>kind+":"+hash(token);
export function oauthEnabled(){return propertyAgentsEnabled() && process.env.PROPERTY_OAUTH_ENABLED==="1";}
export function requireOAuth(){if(!oauthEnabled())throw new OAuthError("temporarily_unavailable",503);}
export function approvedPropertyUser(email?:string|null){return !!email && (process.env.PROPERTY_OAUTH_ALLOWED_EMAILS||"").split(",").map(x=>x.trim().toLowerCase()).includes(email.toLowerCase());}
/** Account admission is distinct from OAuth consent. Verified email comes only from the server's auth adapter. */
export async function eligiblePropertyUser(user:{id:string;email:string},db:DB=prisma){
  if(db!==prisma)await db.$queryRaw`SELECT id FROM "User" WHERE id=${user.id} FOR UPDATE`;
  const denied=(process.env.PROPERTY_OAUTH_BLOCKED_EMAILS||"").split(",").map(x=>x.trim().toLowerCase());
  if(denied.includes(user.email.toLowerCase()) || await get(db,"account-block",user.id))return false;
  const account=await db.user.findUnique({where:{id:user.id},select:{email:true,emailVerified:true}});
  if(account?.email?.toLowerCase()!==user.email.toLowerCase())return false;
  return approvedPropertyUser(user.email) || (process.env.PROPERTY_OAUTH_VERIFIED_CUSTOMERS!=="0" && !!account.emailVerified);
}
export function allowedPropertyRedirect(value:string){
  try {
    if(/[\s\\\u0000-\u001f\u007f]/.test(value))return false;
    const u=new URL(value);
    if(u.username||u.password||u.hash)return false;
    if(["code","state","iss","error"].some(k=>u.searchParams.has(k)))return false;
    // OAuth callback registration is provider-neutral. These URLs are never
    // fetched by this server. Authorization still requires exact URI matching,
    // the approved user's explicit consent and a client-bound S256 verifier.
    if(["localhost","127.0.0.1","[::1]"].includes(u.hostname))return ["http:","https:"].includes(u.protocol);
    if(u.protocol!=="https:"||isIP(u.hostname.replace(/[\[\]]/g,"")))return false;
    const host=u.hostname.toLowerCase();
    if(!host.includes(".")||host.endsWith(".")||/\.(localhost|local|internal|invalid|test|example)$/.test(host))return false;
    return host.split(".").every(label=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label));
  } catch{return false;}
}
const Client=z.object({client_id:z.string(),client_name:z.string(),redirect_uris:z.array(z.string()).min(1).max(5)});
const AuthRequest=z.object({client_id:z.string().min(1).max(200),redirect_uri:z.string().max(500),response_type:z.literal("code"),
  code_challenge:z.string().regex(/^[A-Za-z0-9_-]{43}$/),code_challenge_method:z.literal("S256"),
  resource:z.literal(PROPERTY_RESOURCE),scope:z.string().max(100).default(PROPERTY_SCOPE),state:z.string().max(1000).optional()});
const Grant=z.object({request:AuthRequest,userId:z.string(),email:z.string(),sessionVersion:z.number(),family:z.string(),scope:z.string()});
type GrantData=z.infer<typeof Grant>;

async function put(db:DB,kind:string,token:string,payload:unknown,seconds:number){
  await db.$executeRaw`INSERT INTO "PropertyOAuthRecord" (id,kind,"expiresAt",payload) VALUES (${key(kind,token)},${kind},${new Date(Date.now()+seconds*1000)},${JSON.stringify(payload)}::jsonb)`;
}
async function get(db:DB,kind:string,token:string,consume=false){
  const id=key(kind,token);
  const rows=consume ? await db.$queryRaw<RecordRow[]>`DELETE FROM "PropertyOAuthRecord" WHERE id=${id} AND kind=${kind} AND "expiresAt">NOW() RETURNING payload` :
    await db.$queryRaw<RecordRow[]>`SELECT payload FROM "PropertyOAuthRecord" WHERE id=${id} AND kind=${kind} AND "expiresAt">NOW()`;
  return rows[0]?.payload;
}
export async function registerPropertyClient(input:unknown){
  requireOAuth();
  const schema=z.object({redirect_uris:z.array(z.string().max(500)).min(1).max(5),client_name:z.string().trim().min(1).max(120).regex(/^[^\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]+$/).optional(),
    token_endpoint_auth_method:z.literal("none").optional(),grant_types:z.array(z.enum(["authorization_code","refresh_token"])).optional(),response_types:z.array(z.literal("code")).optional()}).passthrough();
  const p=schema.safeParse(input);if(!p.success||!p.data.redirect_uris.every(allowedPropertyRedirect))throw new OAuthError("invalid_client_metadata");
  const client={client_id:secret(),client_name:p.data.client_name||new URL(p.data.redirect_uris[0]).hostname,redirect_uris:[...new Set(p.data.redirect_uris)]};
  await put(prisma,"client",client.client_id,client,365*86400);
  await prisma.$executeRaw`DELETE FROM "PropertyOAuthRecord" WHERE "expiresAt"<NOW()`;
  return {...client,token_endpoint_auth_method:"none",grant_types:["authorization_code","refresh_token"],response_types:["code"],scope:PROPERTY_SCOPE+" offline_access"};
}
export async function validatePropertyAuthorization(input:unknown){
  requireOAuth();const parsed=AuthRequest.safeParse(input);if(!parsed.success)throw new OAuthError("invalid_request");
  const request=parsed.data, scopes=request.scope.split(/\s+/).filter(Boolean);
  if(!scopes.includes(PROPERTY_SCOPE)||scopes.some(x=>![PROPERTY_SCOPE,"offline_access"].includes(x)))throw new OAuthError("invalid_scope");
  const parsedClient=Client.safeParse(await get(prisma,"client",request.client_id));
  if(!parsedClient.success)throw new OAuthError("invalid_client");
  if(!allowedPropertyRedirect(request.redirect_uri)||!parsedClient.data.redirect_uris.includes(request.redirect_uri))throw new OAuthError("invalid_request");
  return {request,client:parsedClient.data};
}
export async function createPropertyConsent(input:unknown,user:{id:string;email:string}){
  const {request,client}=await validatePropertyAuthorization(input);
  if(!await eligiblePropertyUser(user))throw new OAuthError("access_denied",403);
  const account=await prisma.user.findUnique({where:{id:user.id},select:{sessionVersion:true}});
  if(!account)throw new OAuthError("access_denied",403);
  const consent=secret();const grant:GrantData={request,userId:user.id,email:user.email.toLowerCase(),sessionVersion:account.sessionVersion,family:secret(),scope:request.scope};
  await put(prisma,"consent",consent,grant,600);return {consent,client};
}
export async function finishPropertyConsent(consent:string,user:{id:string;email:string},allow:boolean){
  requireOAuth();
  return prisma.$transaction(async tx=>{
    const data=Grant.safeParse(await get(tx,"consent",consent,true));
    if(!data.success || data.data.userId!==user.id || data.data.email!==user.email.toLowerCase() || !await eligiblePropertyUser(user,tx))throw new OAuthError("access_denied",403);
    const grant=data.data;const redirect=new URL(grant.request.redirect_uri);
    redirect.searchParams.set("iss",OAUTH_ISSUER);if(grant.request.state!==undefined)redirect.searchParams.set("state",grant.request.state);
    if(allow){const code=secret();await put(tx,"code",code,grant,120);redirect.searchParams.set("code",code);}else redirect.searchParams.set("error","access_denied");
    return redirect.toString();
  });
}
async function validUser(db:DB,grant:GrantData){
  if(!await eligiblePropertyUser({id:grant.userId,email:grant.email},db))return false;
  const u=await db.user.findUnique({where:{id:grant.userId},select:{email:true,sessionVersion:true}});
  return u?.email?.toLowerCase()===grant.email && u.sessionVersion===grant.sessionVersion && !await get(db,"revoked",grant.family);
}
export async function exchangePropertyToken(input:Record<string,string>){
  requireOAuth();
  if(input.resource!==PROPERTY_RESOURCE || !input.client_id || input.client_secret)throw new OAuthError("invalid_request");
  if(!["authorization_code","refresh_token"].includes(input.grant_type))throw new OAuthError("unsupported_grant_type");
  const result=await prisma.$transaction(async tx=>{
    const kind=input.grant_type==="authorization_code"?"code":"refresh",token=kind==="code"?input.code:input.refresh_token;
    if(!token || token.length>200)throw new OAuthError("invalid_grant");
    // Atomic consumption and issuance: concurrent exchanges cannot replay a code/token.
    const parsed=Grant.safeParse(await get(tx,kind,token,true));
    if(!parsed.success){
      if(kind==="refresh"){
        const reused=z.object({family:z.string(),clientId:z.string()}).safeParse(await get(tx,"used-refresh",token));
        if(reused.success&&reused.data.clientId===input.client_id){
          await tx.$executeRaw`INSERT INTO "PropertyOAuthRecord" (id,kind,"expiresAt",payload) VALUES (${key("revoked",reused.data.family)},'revoked',${new Date(Date.now()+8*86400*1000)},'{}'::jsonb) ON CONFLICT(id) DO NOTHING`;
          // Commit revocation before returning the error, rather than rolling it back.
          return {error:"invalid_grant"} as const;
        }
      }
      throw new OAuthError("invalid_grant");
    }
    const grant=parsed.data;
    if(grant.request.client_id!==input.client_id || !await validUser(tx,grant))throw new OAuthError("invalid_grant");
    if(kind==="code"){
      if(input.redirect_uri!==grant.request.redirect_uri || !/^[A-Za-z0-9._~-]{43,128}$/.test(input.code_verifier||"") || createHash("sha256").update(input.code_verifier).digest("base64url")!==grant.request.code_challenge)throw new OAuthError("invalid_grant");
    }else {
      if(input.scope && input.scope!==grant.scope)throw new OAuthError("invalid_scope");
      await put(tx,"used-refresh",token,{family:grant.family,clientId:input.client_id},8*86400);
    }
    const access=secret();await put(tx,"access",access,grant,3600);
    let refresh:string|undefined;
    if(grant.scope.split(/\s+/).includes("offline_access")){refresh=secret();await put(tx,"refresh",refresh,grant,7*86400);}
    return {access_token:access,token_type:"Bearer",expires_in:3600,scope:grant.scope,...(refresh?{refresh_token:refresh}:{})};
  });
  if("error" in result)throw new OAuthError(result.error || "invalid_grant");
  return result;
}
export async function verifyPropertyOAuthToken(token:string){
  if(!oauthEnabled()||token.length>200)return null;
  const parsed=Grant.safeParse(await get(prisma,"access",token));
  if(!parsed.success||!await validUser(prisma,parsed.data))return null;
  if(parsed.data.request.resource!==PROPERTY_RESOURCE||!parsed.data.scope.split(/\s+/).includes(PROPERTY_SCOPE))return null;
  return parsed.data.family;
}
export async function revokePropertyToken(token:string,clientId:string){
  requireOAuth();
  if(token.length>200||clientId.length>200)return;
  await prisma.$transaction(async tx=>{
    const grant=Grant.safeParse(await get(tx,"access",token) ?? await get(tx,"refresh",token));
    if(!grant.success||grant.data.request.client_id!==clientId)return;
    await tx.$executeRaw`INSERT INTO "PropertyOAuthRecord" (id,kind,"expiresAt",payload) VALUES (${key("revoked",grant.data.family)},'revoked',${new Date(Date.now()+8*86400*1000)},'{}'::jsonb) ON CONFLICT(id) DO NOTHING`;
  });
}
export function propertyOAuthMetadata(){return {issuer:OAUTH_ISSUER,authorization_endpoint:OAUTH_ISSUER+"/housing/connect",token_endpoint:OAUTH_ISSUER+"/api/property-oauth/token",registration_endpoint:OAUTH_ISSUER+"/api/property-oauth/register",revocation_endpoint:OAUTH_ISSUER+"/api/property-oauth/revoke",response_types_supported:["code"],grant_types_supported:["authorization_code","refresh_token"],token_endpoint_auth_methods_supported:["none"],code_challenge_methods_supported:["S256"],scopes_supported:[PROPERTY_SCOPE,"offline_access"],authorization_response_iss_parameter_supported:true};}
export function propertyResourceMetadata(){return {resource:PROPERTY_RESOURCE,authorization_servers:[OAUTH_ISSUER],scopes_supported:[PROPERTY_SCOPE],bearer_methods_supported:["header"],resource_name:"T-Agent Property Facts",resource_documentation:OAUTH_ISSUER+"/housing/agents"};}

export async function setPropertyAccountBlocked(userId:string,blocked:boolean,actor:string){
  const account=await prisma.user.findUnique({where:{id:userId},select:{id:true}});
  if(!account)throw new OAuthError("account_not_found",404);
  await prisma.$transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM "User" WHERE id=${userId} FOR UPDATE`;
    const id=key("account-block",userId);
    await tx.$executeRaw`DELETE FROM "PropertyOAuthRecord" WHERE id=${id} AND kind='account-block'`;
    if(blocked)await put(tx,"account-block",userId,{blocked:true},100*365*86400);
    // Delete property grants on either transition without signing the customer out of unrelated products.
    await tx.$executeRaw`DELETE FROM "PropertyOAuthRecord" WHERE kind IN ('consent','code','access','refresh') AND payload->>'userId'=${userId}`;
    await put(tx,"access-audit",secret(),{userId,blocked,actor,at:new Date().toISOString()},365*86400);
  });
}
export async function propertyAccountBlocked(userId:string){return !!await get(prisma,"account-block",userId);}
