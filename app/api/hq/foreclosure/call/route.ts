import { z } from "zod";
import { getTwilioClient } from "@/lib/twilio";
import { WD_AGENT_E164 } from "@/lib/wd/call-numbers";
import { twilioWebhookUrl } from "@/lib/wd/click-to-call";
import { owner, body, failure, response } from "@/lib/foreclosure/http";
import { startApprovedCall } from "@/lib/foreclosure/calls";
import { normalizePhone, PipelineError } from "@/lib/foreclosure/policy";
export const runtime = "nodejs";
export async function POST(request: Request) {
  try {
    const actor = await owner(request);
    if (process.env.FORECLOSURE_LIVE_CALLS !== "1") throw new PipelineError("Pipeline calling is not enabled");
    if (!process.env.FORECLOSURE_VOICE_FROM) throw new PipelineError("Choose the approved caller ID before enabling calls");
    const from = normalizePhone(process.env.FORECLOSURE_VOICE_FROM), c = z.object({ touchId: z.string().min(1).max(200) }).strict().parse(await body(request));
    return response(await startApprovedCall(c.touchId, actor, async claim => {
      const url = twilioWebhookUrl(`/api/hq/foreclosure/call/bridge?claim=${claim}`);
      const call = await getTwilioClient().calls.create({ to: WD_AGENT_E164, from, url, method: "POST", timeout: 25, statusCallback: `${url}&owner=1`, statusCallbackMethod: "POST", statusCallbackEvent: ["completed"] });
      return call.sid;
    }));
  } catch (e) { return failure(e); }
}
