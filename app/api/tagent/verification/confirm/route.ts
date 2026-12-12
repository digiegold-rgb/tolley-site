import { account,response,readBody,AccessError } from "@/lib/tagent/access";
import { confirmVerification } from "@/lib/tagent/auto-verification";
export const maxDuration=60;
export async function POST(r:Request){return response(async()=>{const a=await account(r);const body=await readBody(r,1024);if(!body||typeof body!=="object"||!("token" in body))throw new AccessError(400,"Verification token required");return confirmVerification(a.userId,body.token);});}
