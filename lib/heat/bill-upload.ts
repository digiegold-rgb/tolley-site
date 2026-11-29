import "server-only";
import { NextRequest, NextResponse } from "next/server";
import { validateHeatAccess } from "./auth";
import type { BillFile } from "./bill-store";

export async function billWriteAccess(request: NextRequest) {
  if (!await validateHeatAccess()) return NextResponse.json({error:"Unlock Heat first."},{status:401});
  try {
    const origin = new URL(request.headers.get("origin") || "");
    if (origin.host !== request.headers.get("host") || !(origin.protocol === "https:" || (process.env.NODE_ENV !== "production" && origin.protocol === "http:"))) throw new Error();
  } catch { return NextResponse.json({error:"Invalid origin."},{status:403}); }
  return null;
}

/** Bound bytes even without Content-Length before multipart parsing. Under Vercel's request limit. */
export async function billForm(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) throw new Error("Choose a bill PDF or photo.");
  const chunks: Uint8Array[] = []; let size = 0;
  while (true) {
    const {done,value} = await reader.read(); if (done) break;
    size += value.length;
    if (size > 3_500_000) { await reader.cancel(); throw new Error("Use a file smaller than 3 MB."); }
    chunks.push(value);
  }
  return new Response(Buffer.concat(chunks), {headers:{"Content-Type":request.headers.get("content-type") || ""}}).formData();
}
export async function billFile(value: FormDataEntryValue | null): Promise<BillFile | null> {
  if (!(value instanceof File) || !value.size) return null;
  if (value.size > 3_000_000) throw new Error("Use a file smaller than 3 MB.");
  const bytes = Buffer.from(await value.arrayBuffer());
  const mime = bytes.subarray(0,5).toString() === "%PDF-" ? "application/pdf"
    : bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])) ? "image/png"
    : bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 ? "image/jpeg"
    : bytes.subarray(0,4).toString() === "RIFF" && bytes.subarray(8,12).toString() === "WEBP" ? "image/webp" : null;
  if (!mime) throw new Error("Choose a PDF, JPG, PNG or WebP bill.");
  return {bytes,mime,name:value.name.replace(/[^a-zA-Z0-9._ -]/g,"_").slice(0,120) || "Spire bill"};
}
