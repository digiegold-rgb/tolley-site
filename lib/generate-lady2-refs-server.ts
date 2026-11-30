/**
 * Server fetch for Lady 2 refs. Never returns a public URL to the caller.
 */

import { fetchPrivateBlobJobImage, fetchSparkJobImage, type FetchedJobImage } from "./generate-output-persist";
import { sparkStoreConfig } from "./generate-output";
import {
  isLady2Location,
  lady2RefLocation,
  type Lady2RefSlot,
} from "./generate-lady2-refs";

function contentTypeForRelative(relative: string): string {
  if (/\.png$/i.test(relative)) return "image/png";
  if (/\.webp$/i.test(relative)) return "image/webp";
  if (/\.jpe?g$/i.test(relative)) return "image/jpeg";
  return "application/octet-stream";
}

export async function fetchConfiguredLady2Ref(
  slot: Lady2RefSlot,
  env: NodeJS.ProcessEnv = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<FetchedJobImage> {
  const loc = lady2RefLocation(slot, env);
  if (!isLady2Location(loc)) {
    throw new Error(`Lady 2 ${slot} ref is not configured: ${loc.error}`);
  }
  if (loc.kind === "blob") return fetchPrivateBlobJobImage(loc.pathname, env);
  if (loc.kind === "spark-job") {
    return fetchSparkJobImage(loc.jobId, loc.index, env, fetchImpl, loc.ext === "mp4" ? "mp4" : "png");
  }
  const cfg = sparkStoreConfig(env);
  if (!cfg) {
    throw new Error("Spark store is not configured. Set GENERATE_SPARK_STORE_URL and GENERATE_SPARK_STORE_KEY.");
  }
  const url = `${cfg.baseUrl}/refs/${loc.relative.split("/").map(encodeURIComponent).join("/")}`;
  const res = await fetchImpl(url, {
    headers: {
      Authorization: `Bearer ${cfg.key}`,
      "x-api-key": cfg.key,
    },
    cache: "no-store",
  });
  if (!res.ok || !res.body) {
    throw new Error(`Spark Lady 2 ref not found (${res.status}). Place the file under the store refs/ directory.`);
  }
  return {
    body: res.body,
    contentType: res.headers.get("content-type") || contentTypeForRelative(loc.relative),
  };
}
