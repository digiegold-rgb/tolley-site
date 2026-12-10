import { serviceAuth } from "@/lib/leads/service-auth";
import { body, response, failure } from "@/lib/leads/service-http";
import { acknowledgeMlsStop, mlsRuntimeSchema, readMlsControl, stopMlsGrid } from "@/lib/mls-grid-control";

export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  try {
    await serviceAuth(req, "mls:control", 120);
    const control = await readMlsControl();
    return response({ paused: control.paused, revision: control.revision });
  } catch (error) { return failure(error); }
}
export async function POST(req: Request) {
  try {
    const key = await serviceAuth(req, "mls:control", 120);
    const value = mlsRuntimeSchema.parse(await body(req, 6000));
    if (value.localPaused && !(await readMlsControl()).paused) {
      await stopMlsGrid("controller:" + key.id, "Spark safety hold");
    }
    await acknowledgeMlsStop(value);
    return response({ saved: true });
  } catch (error) { return failure(error); }
}
