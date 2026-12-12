import Tool from "@/components/shop/manage/affiliates";
import { requireOwnerTool } from "@/lib/leads/owner-tool-auth";

export const metadata = { title: "Affiliate links | Shop" };

export default async function Page() {
  await requireOwnerTool("/shop/manage/affiliates");
  return <Tool />;
}
