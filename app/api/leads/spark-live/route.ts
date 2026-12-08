import { ownerToolSession } from "@/lib/leads/owner-tool-auth";
import { sparkSnapshot } from "@/lib/leads/spark-live-store";
export const dynamic = "force-dynamic";
export async function GET() {
  const session = await ownerToolSession();
  const headers = { "Cache-Control": "private, no-store" };
  if (!session?.user?.id) return Response.json({ error: "Owner sign-in and MFA required" }, { status: 401, headers });
  try { return Response.json(await sparkSnapshot(session.user.id), { headers }); }
  catch { return Response.json({ error: "Spark activity could not be loaded. Try again." }, { status: 503, headers }); }
}
