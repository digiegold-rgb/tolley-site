import { NextRequest, NextResponse } from "next/server";
import { validateHeatAccess } from "@/lib/heat/auth";
import { readBillFile } from "@/lib/heat/bill-store";
export const dynamic = "force-dynamic";
export async function GET(_request: NextRequest, {params}: {params: Promise<{id:string}>}) {
  if (!await validateHeatAccess()) return NextResponse.json({error:"Unauthorized"},{status:401});
  const {id} = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response(null,{status:404});
  try {
    const file = await readBillFile(id);
    if (!file) return new Response(null,{status:404});
    return new Response(new Uint8Array(file.file),{headers:{"Content-Type":file.mime,"Content-Disposition":`attachment; filename="spire-bill.${file.mime === "application/pdf" ? "pdf" : file.mime.split("/")[1]}"`,"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Content-Security-Policy":"sandbox"}});
  } catch { return NextResponse.json({error:"Bill unavailable."},{status:503}); }
}
