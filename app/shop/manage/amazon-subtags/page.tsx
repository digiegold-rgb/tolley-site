import Tool from "@/components/shop/manage/amazon-subtags";
import { requireOwnerTool } from "@/lib/leads/owner-tool-auth";

export const metadata = { title: "Amazon tracking | Shop" };

export default async function Page() {
  await requireOwnerTool("/shop/manage/amazon-subtags");
  return <Tool />;
}
