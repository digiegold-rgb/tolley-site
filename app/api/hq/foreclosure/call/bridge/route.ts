import { NextRequest, NextResponse } from "next/server";
import { WD_AGENT_E164 } from "@/lib/wd/call-numbers";
import { readTwilioParams, twilioSignatureOk, twimlResponse } from "@/lib/wd/voice-request";
import { xmlEscape, twilioWebhookUrl } from "@/lib/wd/click-to-call";
import { claimApprovedBridge, recordCallOutcome } from "@/lib/foreclosure/calls";
export const runtime = "nodejs";
export async function POST(request: NextRequest) {
  try {
    const params = await readTwilioParams(request);
    if (!twilioSignatureOk(request, params)) return NextResponse.json({ error: "Invalid signature" }, { status: 403 });
    const claim = request.nextUrl.searchParams.get("claim") || "", from = process.env.FORECLOSURE_VOICE_FROM || "";
    if (!from || params.To !== WD_AGENT_E164 || params.From !== from || !params.CallSid) return twimlResponse("<Response><Hangup/></Response>");
    if (request.nextUrl.searchParams.has("owner") || request.nextUrl.searchParams.has("complete")) {
      const ownerLeg = request.nextUrl.searchParams.has("owner");
      await recordCallOutcome(claim, params.CallSid, ownerLeg ? params.CallStatus : params.DialCallStatus, ownerLeg);
      return twimlResponse("<Response><Hangup/></Response>");
    }
    if (process.env.FORECLOSURE_LIVE_CALLS !== "1") return twimlResponse("<Response><Hangup/></Response>");
    const target = await claimApprovedBridge(claim, params.CallSid);
    const action = twilioWebhookUrl(`/api/hq/foreclosure/call/bridge?claim=${claim}&complete=1`);
    return twimlResponse(`<Response><Say>Connecting your approved call.</Say><Dial callerId="${xmlEscape(from)}" timeout="30" answerOnBridge="true" action="${xmlEscape(action)}" method="POST"><Number>${xmlEscape(target)}</Number></Dial></Response>`);
  } catch { return twimlResponse("<Response><Hangup/></Response>"); }
}
