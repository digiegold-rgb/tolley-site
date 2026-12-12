import Tool from "@/components/shop/manage/arbitrage";
import { requireOwnerTool } from "@/lib/leads/owner-tool-auth";

export const metadata = { title: "Arbitrage | Shop" };

export default async function Page() {
  await requireOwnerTool("/shop/manage/arbitrage");
  return <Tool />;
}
