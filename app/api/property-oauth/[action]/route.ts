import { createHash } from "node:crypto";
import { consumeRateLimit } from "@/lib/rate-limit";
import { OAuthError, OAUTH_HEADERS, OAUTH_ISSUER, eligiblePropertyUser, createPropertyConsent, exchangePropertyToken, finishPropertyConsent, registerPropertyClient, requireOAuth, revokePropertyToken, validatePropertyAuthorization } from "@/lib/property-oauth";
export const runtime="nodejs";
export const dynamic="force-dynamic";
type Context={params:Promise<{action:string}>};
const escape=(s:string)=>s.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]!));
function failure(err:unknown){return Response.json({error:err instanceof OAuthError?err.error:"temporarily_unavailable"},{status:err instanceof OAuthError?err.status:503,headers:OAUTH_HEADERS});}
// no-referrer makes browser form POSTs send Origin: null, failing our CSRF check.
// Preserve the same-origin form's Origin without exposing OAuth URLs to other sites.
function authorizationPage(content:string,status=200,callback?:string){
  // Browsers also apply form-action to the POST's redirect to the assistant.
  // callback has already passed exact registered-redirect validation.
  const formAction=callback?`'self' ${new URL(callback).origin}`:"'self'";
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Connect T-Agent Property Facts</title><body style="font:18px/1.6 system-ui;margin:3rem auto;max-width:38rem;padding:1rem;color:#10233d;background:#f8fafc"><main><p><a href="tel:+19132833826">Call Jared · 913-283-3826</a></p>${content}</main></body></html>`,{status,headers:{...OAUTH_HEADERS,"Referrer-Policy":"same-origin","Content-Type":"text/html; charset=utf-8","Content-Security-Policy":`default-src 'none'; style-src 'unsafe-inline'; form-action ${formAction}; frame-ancestors 'none'; base-uri 'none'`}});
}
async function rate(request:Request){
  const ip=request.headers.get("x-vercel-forwarded-for")?.split(",")[0]||request.headers.get("x-forwarded-for")?.split(",")[0]||"unknown";
  const k=createHash("sha256").update(ip).digest("hex");
  if(!(await consumeRateLimit("property:oauth:"+k,30,60)).allowed)throw new OAuthError("slow_down",429);
}
async function body(request:Request){
  const reader=request.body?.getReader();if(!reader)throw new OAuthError("invalid_request");
  const chunks:Uint8Array[]=[];let size=0;
  for(;;){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>8192){await reader.cancel();throw new OAuthError("invalid_request",413);}chunks.push(value);}
  return Buffer.concat(chunks).toString();
}
async function user(){
  const {auth}=await import("@/auth");const session=await auth();
  if(!session?.user?.id||!session.user.email||session.mfaRequired||session.impersonatedBy)return null;
  // Use the primary login identity, not a selected Jelly Studio workspace tab.
  const {readMfaIdentity}=await import("@/lib/auth/mfa-session");const identity=await readMfaIdentity();
  if(!identity || identity.email.toLowerCase()!==session.user.email.toLowerCase())return null;
  const account={id:identity.userId,email:identity.email};
  return await eligiblePropertyUser(account)?account:null;
}
export async function GET(request:Request,{params}:Context){
  try {
    if((await params).action!=="authorize")return new Response(null,{status:405,headers:OAUTH_HEADERS});
    requireOAuth();await rate(request);
    const query=Object.fromEntries(new URL(request.url).searchParams);
    await validatePropertyAuthorization(query);
    const account=await user();
    if(!account){
      const {auth}=await import("@/auth");const session=await auth();
      if(session?.user?.id&&!session.mfaRequired){
        const next=new URL(request.url);const signout=new URL("/api/auth/signout",OAUTH_ISSUER);signout.searchParams.set("callbackUrl",OAUTH_ISSUER+"/housing/connect"+next.search);
        const verify=new URL("/housing/sign-in",OAUTH_ISSUER);verify.searchParams.set("callbackUrl","/housing/connect"+next.search);
        const primaryId=session.workspace?.rootUserId || session.user.id;
        const {prisma}=await import("@/lib/prisma");
        const profile=session.impersonatedBy ? null : await prisma.user.findUnique({where:{id:primaryId},select:{emailVerified:true}});
        const canVerify=profile && !profile.emailVerified && process.env.PROPERTY_OAUTH_VERIFIED_CUSTOMERS!=="0";
        const guidance=canVerify
          ? `<p>Verify this address with a link sent to your own inbox, then review your assistant’s connection. First verification signs out earlier sessions and clears a password set before verification. Use Forgot password if you want to set one again.</p><p><a href="${escape(verify.toString())}">Verify my email and continue</a></p>`
          : "<p>This sign-in does not have access to the property tools. Contact Jared about account access or sign in with another account.</p>";
        return authorizationPage(`<h1>Check your Tolley sign-in</h1><p>Signed in as ${escape(session.user.email||"your current account")}.</p>${guidance}<p><a href="${escape(signout.toString())}">Sign out and reconnect with the correct account</a></p><p><a href="/housing/agents">Connection help</a></p>`,403);
      }
      const next=new URL(request.url);const login=new URL(session?.mfaRequired?"/login/mfa-challenge":"/housing/sign-in",OAUTH_ISSUER);login.searchParams.set("callbackUrl","/housing/connect"+next.search);return new Response(null,{status:303,headers:{...OAUTH_HEADERS,Location:login.toString()}});
    }
    const {consent,client}=await createPropertyConsent(query,account);
    const origin=escape(new URL(query.redirect_uri).origin);
    return authorizationPage(`<h1>Connect ${escape(client.client_name)} to property facts</h1>
      <p>Client name supplied by the connecting app. Check that you recognize the address receiving this connection: <strong style="overflow-wrap:anywhere">${origin}</strong>.</p>
      <p>Signed in as <strong>${escape(account.email)}</strong>.</p>
      <p>Your assistant is asking to:</p><ul><li>Find permitted Kansas City area listings and look up a home.</li><li>Compare homes and estimate costs using assumptions you can change.</li><li>Show directions links for places you choose.</li></ul>
      <form method="post" action="/api/property-oauth/authorize"><input type="hidden" name="consent" value="${escape(consent)}"><button name="decision" value="allow" style="font:inherit;padding:.7rem 1rem;background:#096457;color:white;border:0;border-radius:.4rem">Connect read-only property tools</button> <button name="decision" value="deny" style="font:inherit;padding:.65rem 1rem">Cancel</button></form>
      <details style="margin:1.5rem 0"><summary>Connection details and data terms</summary>
      <p>Exact callback address: <code style="overflow-wrap:anywhere">${escape(query.redirect_uri)}</code></p>
      <p>Answers include listing attribution, freshness dates and a source link. This connection cannot read customer records, private research, seller contacts or MLS credentials, or send messages. It does not permit model training, bulk copying or a retained property database.</p>
      <p>Use this connection under your approved MLS AI-use terms and assistant data controls. Access tokens expire after one hour; an offline connection can renew access for up to seven days per refresh token. Disconnect in your assistant to stop using it.</p></details>
      <p><a href="/housing/property-terms">Property data terms</a> · <a href="/privacy">Privacy</a></p>`,200,query.redirect_uri);
  }catch(err){return failure(err);}
}
export async function POST(request:Request,{params}:Context){
  try {
    requireOAuth();await rate(request);const action=(await params).action;
    if(action==="register"){
      if(!request.headers.get("content-type")?.includes("application/json"))throw new OAuthError("invalid_request");
      let input:unknown;try{input=JSON.parse(await body(request));}catch{throw new OAuthError("invalid_request");}
      return Response.json(await registerPropertyClient(input),{status:201,headers:OAUTH_HEADERS});
    }
    if(!request.headers.get("content-type")?.includes("application/x-www-form-urlencoded"))throw new OAuthError("invalid_request");
    const form=new URLSearchParams(await body(request));
    for(const name of new Set(form.keys()))if(form.getAll(name).length!==1)throw new OAuthError("invalid_request");
    const input=Object.fromEntries(form);
    if(action==="authorize"){
      if(request.headers.get("origin")!==new URL(process.env.APP_URL||OAUTH_ISSUER).origin)throw new OAuthError("access_denied",403);
      const account=await user();if(!account)throw new OAuthError("access_denied",403);
      if(!input.consent||input.consent.length>200||!["allow","deny"].includes(input.decision))throw new OAuthError("invalid_request");
      return new Response(null,{status:303,headers:{...OAUTH_HEADERS,Location:await finishPropertyConsent(input.consent,account,input.decision==="allow")}});
    }
    if(action==="token")return Response.json(await exchangePropertyToken(input),{headers:OAUTH_HEADERS});
    if(action==="revoke"){await revokePropertyToken(input.token||"",input.client_id||"");return new Response(null,{status:200,headers:OAUTH_HEADERS});}
    return new Response(null,{status:404,headers:OAUTH_HEADERS});
  }catch(err){return failure(err);}
}
