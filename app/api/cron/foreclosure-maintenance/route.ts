import { secretEquals } from "@/lib/secret-compare";
import { runAutomation } from "@/lib/foreclosure/automation";
import { failure,response } from "@/lib/foreclosure/http";
export const runtime="nodejs";
export const maxDuration=120;
export async function GET(request:Request){
 if(!process.env.CRON_SECRET || !secretEquals(request.headers.get("authorization"),`Bearer ${process.env.CRON_SECRET}`))return response({error:"Unauthorized"},401);
 try{const result=await runAutomation();return response(result,"ok" in result && !result.ok ? 503 : 200);}catch(e){return failure(e);}
}
