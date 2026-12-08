import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { isAdminEmail } from "@/lib/admin-auth";
import NarrprUpload from "@/components/leads/NarrprUpload";
import NarrprDashboard from "./NarrprDashboard";

export const dynamic = "force-dynamic";
export default async function NarrprPage() {
  const session = await auth();
  if (session?.mfaRequired) redirect("/login/mfa-challenge?callbackUrl=%2Fleads%2Fnarrpr");
  if (!session?.user?.id) redirect("/login?callbackUrl=%2Fleads%2Fnarrpr");
  const owner = !session.impersonatedBy && isAdminEmail(session.user.email);
  return <div className="space-y-6">
    <header><Link href="/leads" className="text-sm text-teal-200 underline">Back to Today</Link><h1 className="mt-4 text-3xl font-bold">NARRPR Integration</h1><p className="mt-2 text-sm text-white/70">Export your Realtors Property Resource results as CSV, then upload the file below. Review the match results before using the imported information.</p></header>
    <NarrprUpload />
    {owner && <NarrprDashboard />}
  </div>;
}
