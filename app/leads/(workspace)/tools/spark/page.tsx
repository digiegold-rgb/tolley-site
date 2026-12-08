import { requireOwnerTool } from "@/lib/leads/owner-tool-auth";
import SparkLive from "@/components/leads/SparkLive";
export const dynamic = "force-dynamic";
export default async function SparkPage() {
  await requireOwnerTool("/leads/tools/spark");
  return <SparkLive />;
}
