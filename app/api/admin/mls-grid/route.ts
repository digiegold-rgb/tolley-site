import { z } from "zod";
import { ownerToolSession } from "@/lib/leads/owner-tool-auth";
import { PipelineError } from "@/lib/foreclosure/policy";
import { body, response, failure } from "@/lib/foreclosure/http";
import { mlsControlView, readMlsControl, startMlsGrid, stopMlsGrid } from "@/lib/mls-grid-control";

export const dynamic = "force-dynamic";
export async function GET() {
  try {
    if (!(await ownerToolSession())) throw new PipelineError("Admin sign-in and MFA required", 401);
    return response(mlsControlView(await readMlsControl()));
  } catch (error) { return failure(error); }
}
export async function POST(req: Request) {
  try {
    const session = await ownerToolSession();
    if (!session?.user?.id) throw new PipelineError("Admin sign-in and MFA required", 401);
    if (req.headers.get("origin") !== new URL(req.url).origin) throw new PipelineError("Invalid origin", 403);
    const value = z.discriminatedUnion("action", [
      z.object({ action: z.literal("stop") }).strict(),
      z.object({ action: z.literal("start"), providerRestored: z.literal(true), expectedRevision: z.number().int().positive() }).strict(),
    ]).parse(await body(req, 300));
    return response(mlsControlView(value.action === "stop" ? await stopMlsGrid(session.user.id)
      : await startMlsGrid(session.user.id, value.expectedRevision)));
  } catch (error) { return failure(error); }
}
