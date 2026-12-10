import { serviceAuth } from "@/lib/leads/service-auth";
import { body, response, failure } from "@/lib/leads/service-http";
import { acknowledgeMlsStop, mlsRuntimeSchema, readMlsControl, stopMlsGrid } from "@/lib/mls-grid-control";

export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  try {
    await serviceAuth(req, "mls:control", 120);
    const control = await readMlsControl();
    return response({ paused: control.paused, revision: control.revision, legacyEnabled: false,
      startAuthorized: !control.paused && control.startAuthorizedRevision === control.revision,
      startExpiresAt: new Date(control.requestedAt.getTime() + 300_000).toISOString(),
    });
  } catch (error) { return failure(error); }
}
export async function POST(req: Request) {
  try {
    const key = await serviceAuth(req, "mls:control", 120);
    const value = mlsRuntimeSchema.parse(await body(req, 6000));
    const control = await readMlsControl();
    if (value.localPaused && !control.paused && value.revision === control.revision) {
      await stopMlsGrid("controller:" + key.id, "Spark safety hold", value.revision);
    }
    await acknowledgeMlsStop(value);
    return response({ saved: true });
  } catch (error) { return failure(error); }
}
