import { ownerToolSession } from "@/lib/leads/owner-tool-auth";
import { readDirectory } from "@/lib/leads/agent-directory";
export const dynamic="force-dynamic";
export async function GET(req:Request) {
 if(!await ownerToolSession())return Response.json({error:"Admin sign-in and MFA required"},{status:401});
 try {return Response.json(await readDirectory(Object.fromEntries(new URL(req.url).searchParams)),{headers:{"Cache-Control":"private, no-store"}});}
 catch {return Response.json({error:"Directory temporarily unavailable"},{status:503});}
}
