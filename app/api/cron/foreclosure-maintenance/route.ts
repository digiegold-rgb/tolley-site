import { secretEquals } from "@/lib/secret-compare";
import { maintainPipeline } from "@/lib/foreclosure/maintenance";
import { failure,response } from "@/lib/foreclosure/http";
export const runtime="nodejs";
export const maxDuration=120;
export async function GET(request:Request){
 if(!process.env.CRON_SECRET || !secretEquals(request.headers.get("authorization"),`Bearer ${process.env.CRON_SECRET}`))return response({error:"Unauthorized"},401);
 try{return response({ok:true,...await maintainPipeline()});}catch(e){return failure(e);}
}
