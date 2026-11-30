import { parseSparkOutputRef, sparkStoreConfig } from "./generate-output";

/** Stream private Spark output instead of buffering a multi-minute movie in
 * a serverless response. Forward ranges for seeking; never expose store keys. */
export async function streamSparkOutput(jobId: string, stored: string, range: string | null,
  download: boolean, env: NodeJS.ProcessEnv = process.env, fetchImpl: typeof fetch = fetch): Promise<Response | null> {
  const ref = parseSparkOutputRef(stored);
  if (!ref) return null;
  if (ref.jobId !== jobId) throw new Error("Output does not belong to this job.");
  const cfg = sparkStoreConfig(env);
  if (!cfg) throw new Error("Private storage is unavailable.");
  const response = await fetchImpl(`${cfg.baseUrl}/generate-jobs/${encodeURIComponent(jobId)}/${ref.index}`, {
    headers: { Authorization: `Bearer ${cfg.key}`, "x-api-key": cfg.key, ...(range ? { Range: range } : {}) },
    cache: "no-store", signal: AbortSignal.timeout(120000),
  });
  if (!response.ok && response.status !== 416) throw new Error(`Output storage returned HTTP ${response.status}`);
  const headers = new Headers({ "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" });
  for (const name of ["content-type", "content-length", "content-range", "accept-ranges"]) {
    const value = response.headers.get(name);
    if (value) headers.set(name, value);
  }
  if (download) headers.set("Content-Disposition", `attachment; filename="tolley-${jobId.replace(/[^a-zA-Z0-9_-]/g, "")}.${ref.ext}"`);
  return new Response(response.body, { status: response.status, headers });
}
