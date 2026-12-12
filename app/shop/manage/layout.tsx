import Link from "next/link";
import { headers } from "next/headers";
import { requireOwnerTool } from "@/lib/leads/owner-tool-auth";
import { SHOP_TOOLS, shopManagementDestination } from "@/lib/shop/management";
export const metadata = { title: "Store management | Shop", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";
export default async function ShopManagementLayout({ children }: { children: React.ReactNode }) {
  await requireOwnerTool(shopManagementDestination((await headers()).get("x-tolley-destination")));
  return <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 text-white">
    <header><h1 className="text-2xl font-semibold">Store management</h1><p className="mt-2 text-white/60">Products, selling platforms, Amazon links, and store revenue.</p></header>
    <nav aria-label="Store management" className="flex flex-wrap gap-4 text-sm text-purple-200">{SHOP_TOOLS.map(tool => <Link key={tool.slug} href={`/shop/manage/${tool.slug}`}>{tool.label}</Link>)}</nav>
    {children}
  </div>;
}
