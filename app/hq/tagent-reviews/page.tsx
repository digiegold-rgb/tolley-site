import { requireOwnerTool } from "@/lib/leads/owner-tool-auth";
import AgentReviews from "@/components/leads/AgentReviews";
export const dynamic = "force-dynamic";
export default async function Page() { await requireOwnerTool("/hq/tagent-reviews"); return <AgentReviews />; }
