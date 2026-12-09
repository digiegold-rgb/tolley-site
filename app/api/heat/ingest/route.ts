import { NextRequest, NextResponse } from "next/server";
import { heatIngestAuthorized } from "@/lib/heat/auth";
import { parseHeatBody } from "@/lib/heat/parse";
import { saveHeatIngest } from "@/lib/heat/store";
import { rateLimitByIp } from "@/lib/rate-limit";
import { parsePlannerEvents, plannerEventErrorReason } from "@/lib/heat/planner-schema";
import { saveMonthlyGuess } from "@/lib/heat/bill-store";
import { savePlannerEvents } from "@/lib/heat/planner-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_BODY = 1_500_000;

export async function POST(request: NextRequest) {
  if (!heatIngestAuthorized(request.headers.get("authorization"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const limited = await rateLimitByIp(request, "heat:ingest", 120, 3600);
    if (limited) return limited;
  } catch {
    console.error("[heat] ingest rate limit skipped");
  }

  let text: string;
  try {
    text = await request.text();
  } catch {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }
  if (text.length > MAX_BODY) {
    return NextResponse.json({ error: "Payload too large" }, { status: 413 });
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (json && typeof json === "object" && "events" in json) {
    let events;
    try { events = parsePlannerEvents((json as { events: unknown }).events); }
    catch (error) { return NextResponse.json({ error: "Invalid planner events", reason: plannerEventErrorReason(error) }, { status: 400 }); }
    try {
      const saved = await savePlannerEvents(events);
      // A completed-day upload starts each month's immutable guess without a page visit.
      // Forecast failure must not block controller telemetry or command acknowledgements.
      if (events.some(e => e.kind === "daily_model")) {
        try { await saveMonthlyGuess(); } catch { console.warn("[heat] monthly bill guess unavailable"); }
      }
      return NextResponse.json({ ok: true, ...saved });
    }
    catch { return NextResponse.json({ error: "Planner storage unavailable" }, { status: 503 }); }
  }
  const parsed = parseHeatBody(json);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  if (!parsed.batch.snapshots.length && !parsed.batch.days.length && !parsed.batch.reviews.length) {
    return NextResponse.json({ error: "Nothing to store" }, { status: 400 });
  }
  try {
    const saved = await saveHeatIngest(parsed.batch);
    return NextResponse.json({ ok: true, ...saved });
  } catch (error) {
    console.error("[heat] ingest failed", error instanceof Error ? error.name : "error");
    return NextResponse.json({ error: "Heat storage is unavailable" }, { status: 503 });
  }
}
