import { account,response } from "@/lib/tagent/access";
import { beginVerification } from "@/lib/tagent/auto-verification";
export const maxDuration=60;
export async function POST(r:Request){return response(async()=>{const a=await account(r);return beginVerification(a.userId);});}
