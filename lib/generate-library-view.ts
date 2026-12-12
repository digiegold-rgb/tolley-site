/**
 * What the /generate library grid shows.
 *
 * Rendered videos stay in the grid. PNG and JPG outputs stay stored and stay
 * available to pickers such as Image to Video; they are not deleted.
 */

import { isPrimaryVideoRecipe } from "./generate-output-media";

export type LibraryListedJob = {
  id: string;
  status: string;
  recipe?: string;
  card?: unknown;
  output_urls?: readonly string[];
  output_types?: readonly ("image" | "video")[];
  rev?: number;
};

export type LibraryMediaEntry = {
  key: string;
  job: LibraryListedJob;
  index: number;
};

export function libraryMediaPath(jobId: string, index: number, rev?: number): string {
  const base = `/api/generate/jobs/${encodeURIComponent(jobId)}/image?i=${index}`;
  return rev ? `${base}&v=${rev}` : base;
}

/** URL Image to Video already accepts (no cache-bust query). */
export function librarySourcePath(jobId: string, index: number): string {
  return libraryMediaPath(jobId, index);
}

export function libraryOutputKind(job: LibraryListedJob, index: number): "video" | "image" | null {
  const total = job.output_urls?.length ?? 0;
  if (index < 0 || index >= total) return null;
  const typed = job.output_types?.[index];
  if (typed === "video" || typed === "image") return typed;
  if (!job.output_types && index === 0 && isPrimaryVideoRecipe(job.recipe || "")) return "video";
  return "image";
}

function entries(jobs: readonly LibraryListedJob[], kind: "video" | "image"): LibraryMediaEntry[] {
  const out: LibraryMediaEntry[] = [];
  for (const job of jobs) {
    if (job.status !== "done") continue;
    const total = job.output_urls?.length ?? 0;
    for (let index = 0; index < total; index++) {
      if (libraryOutputKind(job, index) !== kind) continue;
      out.push({ key: `${job.id}:${job.rev ?? 0}:${index}`, job, index });
    }
  }
  return out;
}

/** Finished clips shown in the library. Stills are omitted, not removed. */
export function libraryVideoEntries(jobs: readonly LibraryListedJob[]): LibraryMediaEntry[] {
  return entries(jobs, "video");
}

/** Saved stills and posters for pickers. Hidden from the library grid. */
export function libraryStillEntries(jobs: readonly LibraryListedJob[]): LibraryMediaEntry[] {
  return entries(jobs, "image");
}
