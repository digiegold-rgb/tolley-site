import Tool from "@/components/shop/manage/trends";
import { requireOwnerTool } from "@/lib/leads/owner-tool-auth";

export const metadata = { title: "Trends and comparables | Shop" };

export default async function Page() {
  await requireOwnerTool("/shop/manage/trends");
  return <Tool />;
}
