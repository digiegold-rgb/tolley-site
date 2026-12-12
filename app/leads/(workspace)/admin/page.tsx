import Link from "next/link";
import { auth } from "@/auth";
import { redirect } from "next/navigation";
import AdminTabs from "@/components/leads/admin/AdminTabs";
import MlsGridStop from "@/components/leads/admin/MlsGridStop";
import { ownerToolSession } from "@/lib/leads/owner-tool-auth";

export const revalidate = 0;

/**
 * /leads/admin — Admin workspace (Phase 7).
 *
 * Tabs for: Billing · Integrations · MLS Auth · Settings · Analytics ·
 * Workflow · Market Intel. Each tab is a launcher to the existing full-
 * featured route. Sidebar+topbar chrome is preserved on the deep-linked
 * pages.
 */
export default async function AdminPage() {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/login?callbackUrl=/leads/admin");
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold text-white">Admin</h1>
        <p className="text-xs text-white/40">
          Billing, integrations, MLS auth, farm settings, analytics, workflow automation, and market intel.
        </p>
      </div>
      {await ownerToolSession() ? <><MlsGridStop /><Link href="/leads/admin/agents" className="block rounded-2xl border border-blue-400/30 bg-blue-500/10 p-6"><h2 className="text-lg font-semibold">Agent Directory</h2><p className="mt-2 text-sm text-white/60">Search Heartland agents by name, email, phone, license or brokerage. Updated daily.</p></Link></> : null}
      <AdminTabs />
    </div>
  );
}
