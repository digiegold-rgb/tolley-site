import Tool from "@/components/shop/manage/inventory";
import { requireOwnerTool } from "@/lib/leads/owner-tool-auth";

export const metadata = { title: "Inventory and sales | Shop" };

export default async function Page() {
  await requireOwnerTool("/shop/manage/inventory");
  return <Tool />;
}
