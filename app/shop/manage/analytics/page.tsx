import Tool from "@/components/shop/manage/analytics";
import { requireOwnerTool } from "@/lib/leads/owner-tool-auth";

export const metadata = { title: "Business analytics | Shop" };

export default async function Page() {
  await requireOwnerTool("/shop/manage/analytics");
  return <Tool />;
}
