import { secretEquals } from "@/lib/secret-compare";
import { body,failure,response } from "@/lib/foreclosure/http";
import { PipelineError } from "@/lib/foreclosure/policy";
import { executePlugin,isPoint,pluginContext } from "@/lib/foreclosure/plugins";
export const runtime="nodejs";
function authorize(request:Request) {
 if(!secretEquals(request.headers.get("authorization")?.replace(/^Bearer /,""),process.env.GROK_BOT_PLUGIN_TOKEN)) throw new PipelineError("Unauthorized",401);
}
export async function POST(request:Request,{params}:{params:Promise<{point:string}>}) {
 try {authorize(request);const {point}=await params;if(!isPoint(point))throw new PipelineError("Unknown plug-in point",404);return response(await executePlugin(point,await body(request)));}catch(e){return failure(e);}
}
export async function GET(request:Request,{params}:{params:Promise<{point:string}>}) {
 try {authorize(request);if(!isPoint((await params).point))throw new PipelineError("Unknown plug-in point",404);const id=new URL(request.url).searchParams.get("pipelineId");if(!id)throw new PipelineError("pipelineId required",400);return response(await pluginContext(id));}catch(e){return failure(e);}
}
