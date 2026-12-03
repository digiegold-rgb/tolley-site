import { auth } from "@/auth";
import { isVaterAdminEmail } from "@/lib/admin-auth";
import { PipelineError } from "./policy";
import { ZodError } from "zod";
export async function owner(request?:Request) {
 const session=await auth();
 if(!session?.user?.id || session.impersonatedBy || !isVaterAdminEmail(session.user.email)) throw new PipelineError("Owner sign-in and MFA required",401);
 if(request && request.method!=="GET" && request.headers.get("origin")!==new URL(request.url).origin) throw new PipelineError("Invalid request origin",403);
 return session.user.id;
}
export async function body(request:Request, maxBytes=240000) {
 if(Number(request.headers.get("content-length")||0)>maxBytes) throw new PipelineError("Request too large",413);
 const text=await request.text();
 if(Buffer.byteLength(text)>maxBytes) throw new PipelineError("Request too large",413);
 try {return JSON.parse(text);} catch {throw new PipelineError("Invalid JSON",400);}
}
export function response(data:unknown,status=200) { return Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}}); }
export function failure(e:unknown) {
 if(e instanceof PipelineError) return response({error:e.message},e.status);
 if(e instanceof ZodError) return response({error:"Invalid request",issues:e.issues.map(x=>({path:x.path,message:x.message}))},400);
 console.error("[foreclosure] request failed",e instanceof Error?e.name:"unknown");
 return response({error:"Unable to complete the operation; no success was recorded"},500);
}
