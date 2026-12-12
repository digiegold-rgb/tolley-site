import Tool from "@/components/shop/manage/connections";
import { requireOwnerTool } from "@/lib/leads/owner-tool-auth";

export const metadata = { title: "Connections and bulk tools | Shop" };

export default async function Page() {
  await requireOwnerTool("/shop/manage/connections");
  return <Tool />;
}
