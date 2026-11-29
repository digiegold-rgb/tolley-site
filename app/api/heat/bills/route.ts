import { NextRequest, NextResponse } from "next/server";
import { validateHeatAccess } from "@/lib/heat/auth";
import { billSchema } from "@/lib/heat/bills";
import { loadBillsView, saveBill, saveMonthlyGuess } from "@/lib/heat/bill-store";
import { billFile, billForm, billWriteAccess } from "@/lib/heat/bill-upload";
import { chicagoDate } from "@/lib/heat/time";
import { rateLimitByIp } from "@/lib/rate-limit";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  if (!await validateHeatAccess()) return NextResponse.json({error:"Unauthorized"},{status:401});
  try { return NextResponse.json(await loadBillsView(),{headers:{"Cache-Control":"private, no-store"}}); }
  catch { return NextResponse.json({error:"Bill history is unavailable. Try again."},{status:503}); }
}
export async function POST(request: NextRequest) {
  const denied = await billWriteAccess(request); if (denied) return denied;
  const limited = await rateLimitByIp(request,"heat:bills",30,3600); if (limited) return limited;
  if (request.headers.get("content-type")?.startsWith("application/json")) {
    try { await saveMonthlyGuess(); return NextResponse.json(await loadBillsView(),{headers:{"Cache-Control":"no-store"}}); }
    catch { return NextResponse.json({error:"Could not save this month’s guess. Try again."},{status:503}); }
  }
  try {
    const form = await billForm(request);
    const parsed = billSchema.safeParse({start:form.get("start"),end:form.get("end"),amount:form.get("amount") === "" ? NaN : Number(form.get("amount") ?? NaN),usage:form.get("usage") ? Number(form.get("usage")) : null,unit:form.get("unit")});
    if (!parsed.success || parsed.data.end > chicagoDate(new Date())) return NextResponse.json({error:"Check the dates, current charges and usage. Future bill dates are not allowed."},{status:400});
    const file = await billFile(form.get("file"));
    const id = form.get("id");
    if (id && (typeof id !== "string" || !/^[0-9a-f-]{36}$/.test(id))) return NextResponse.json({error:"Invalid bill."},{status:400});
    await saveBill(parsed.data,file,typeof id === "string" ? id : undefined);
    return NextResponse.json(await loadBillsView(),{headers:{"Cache-Control":"no-store"}});
  } catch (e) {
    const message = e instanceof Error ? e.message : "";
    const safe = /^(Choose|Use a file|These dates|Bill not found)/.test(message);
    return NextResponse.json({error:safe ? message : "Bill was not saved. Please try again."},{status:safe ? 400 : 503});
  }
}
