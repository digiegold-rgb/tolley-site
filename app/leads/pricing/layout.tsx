import { headers } from "next/headers";
import { pricingDestination } from "@/lib/leads/navigation";
import Link from "next/link";
import {ThemeSwitch} from "@/components/leads/theme/ThemeProvider";
import { auth } from "@/auth";

export default async function PricingLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  const requested = new URL((await headers()).get("x-tolley-destination") || "/leads/pricing", "https://tolley.invalid");
  const callback = encodeURIComponent(pricingDestination(requested.searchParams.get("tier") || "", requested.searchParams.get("interval") || "monthly"));
  const href = session?.mfaRequired
    ? `/login/mfa-challenge?callbackUrl=${callback}`
    : session?.user?.id ? "/leads" : `/login?callbackUrl=${callback}`;
  const label = session?.mfaRequired ? "Complete sign in" : session?.user?.id ? "Open T-Agent" : "Sign in";
  return <div className="min-h-screen bg-[#0a0814] text-white">
    <nav aria-label="Pricing navigation" className="mx-auto flex max-w-6xl items-center justify-between flex-wrap gap-3 px-5 py-6">
      <Link href="/agent">T-Agent</Link><ThemeSwitch/><Link href={href}>{label}</Link>
    </nav><main className="mx-auto max-w-6xl px-5 py-8">{children}</main>
  </div>;
}
