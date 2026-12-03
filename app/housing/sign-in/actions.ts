"use server";
import { headers } from "next/headers";
import { z } from "zod";
import { signIn } from "@/auth";
import { housingContinuation } from "@/lib/housing-sign-in";

export async function requestHousingLink(email: string, continuation: string): Promise<boolean> {
  const origin=(await headers()).get("origin");
  const expected=process.env.APP_URL || process.env.AUTH_URL || "https://www.tolley.io";
  if (origin!==new URL(expected).origin) return false;
  const callbackUrl=housingContinuation(continuation);
  const address=z.email().max(254).safeParse(typeof email==="string" ? email.trim().toLowerCase() : null);
  if (!callbackUrl || !address.success) return false;
  try {
    const sent=await signIn("email",{email:address.data,redirectTo:callbackUrl,redirect:false});
    return new URL(sent).pathname==="/api/auth/verify-request";
  } catch {return false;}
}
