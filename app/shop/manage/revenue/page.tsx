import Tool from "@/components/shop/manage/revenue";
import { requireOwnerTool } from "@/lib/leads/owner-tool-auth";

export const metadata = { title: "Revenue imports | Shop" };

export default async function Page() {
  await requireOwnerTool("/shop/manage/revenue");
  return <Tool />;
}
