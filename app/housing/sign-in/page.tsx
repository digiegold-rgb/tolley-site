import type { Metadata } from "next";
import Link from "next/link";
import { housingContinuation } from "@/lib/housing-sign-in";
import { HousingEmailForm } from "./email-form";

export const metadata:Metadata={title:"Sign in | Your KC Homes",robots:{index:false,follow:false},referrer:"same-origin"};
export default async function HousingSignIn({searchParams}:{searchParams:Promise<{callbackUrl?:string|string[]}>}) {
  const callbackUrl=housingContinuation((await searchParams).callbackUrl) ?? "/housing/agents";
  return <main className="housing-container py-10">
    <section className="housing-panel mx-auto max-w-xl space-y-5">
      <h1 className="text-3xl font-semibold">Sign in to Your KC Homes</h1>
      <p>Use your own email address. Your secure sign-in link verifies your account and brings you back here to review your assistant’s connection.</p>
      <HousingEmailForm callbackUrl={callbackUrl}/>
      <Link href={"/login?"+new URLSearchParams({callbackUrl})} className="inline-block underline">Use an existing Tolley password</Link>
    </section>
  </main>;
}
