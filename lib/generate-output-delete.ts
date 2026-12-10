/**
 * Delete one /generate library output (gallery cell) and erase its stored file.
 *
 * Pure planning + storage erasure live here so the route stays thin and tests
 * can inject fetch / Blob del without touching real storage.
 */

import { del } from "@vercel/blob";

import {
  blobReadWriteToken,
  isPublicVercelBlobUrl,
  parsePrivateBlobOutputRef,
  parseSparkOutputRef,
  sparkStoreConfig,
} from "./generate-output";
import { isPrimaryVideoRecipe } from "./generate-output-media";
import { BEATS_RECIPE } from "./generate-beats";
import { CINEMA_RECIPE } from "./generate-cinema";
import { LONGFORM_RECIPE } from "./generate-longform";
import { LONGFORM_RUN_RECIPE } from "./generate-longform-run-state";

export const MAX_GENERATE_OUTPUT_INDEX = 7;

/** Saved projects/queues themselves are not gallery items. */
export const PROJECT_RECIPE_LIST: string[] = [BEATS_RECIPE, LONGFORM_RECIPE, CINEMA_RECIPE, LONGFORM_RUN_RECIPE];
const PROJECT_RECIPES = new Set<string>(PROJECT_RECIPE_LIST);

export class GenerateOutputDeleteError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "GenerateOutputDeleteError";
  }
}

export type OutputDeletePlan =
  | { kind: "job"; erase: string[] }
  | { kind: "output"; erase: string[]; nextOutputUrls: string[] };

export function parseOutputIndex(raw: string | null | undefined): number | null {
  if (raw == null || !/^\d{1,2}$/.test(raw)) return null;
  const n = Number(raw);
  return n >= 0 && n <= MAX_GENERATE_OUTPUT_INDEX ? n : null;
}

export function isProjectRecipe(recipe: string): boolean {
  return PROJECT_RECIPES.has(recipe);
}

/**
 * One gallery cell = one output. Delete only that output, except:
 * - last remaining output -> the whole job record goes.
 * - output 0 of a clip recipe -> the whole job goes (the rest are its poster
 *   / extras, and shifting a poster into slot 0 would mislabel it a video).
 */
export function planOutputDelete(row: { recipe: string; outputUrls: string[] }, index: number): OutputDeletePlan {
  const urls = row.outputUrls;
  if (index < 0 || index >= urls.length || !urls[index]?.trim()) {
    throw new GenerateOutputDeleteError("Item not found (already deleted?).", 404);
  }
  const live = urls.filter((u) => typeof u === "string" && u.trim());
  if (live.length !== urls.length) {
    // Gallery indexes skip blanks; refuse rather than guess which slot was meant.
    throw new GenerateOutputDeleteError("This job has blank output slots; refusing to guess which item to delete.", 409);
  }
  if (urls.length === 1 || (index === 0 && isPrimaryVideoRecipe(row.recipe))) {
    return { kind: "job", erase: [...urls] };
  }
  return { kind: "output", erase: [urls[index]], nextOutputUrls: urls.filter((_, i) => i !== index) };
}

export type EraseDeps = {
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
  delImpl?: typeof del;
};

export type EraseResult = "spark" | "private-blob" | "public-blob";

/** Erase one stored output. Already-missing files count as erased (idempotent). */
export async function eraseStoredOutput(jobId: string, stored: string, deps: EraseDeps = {}): Promise<EraseResult> {
  const env = deps.env ?? process.env;
  const fetchImpl = deps.fetchImpl ?? fetch;
  const delImpl = deps.delImpl ?? del;

  const spark = parseSparkOutputRef(stored);
  if (spark) {
    if (spark.jobId !== jobId) throw new GenerateOutputDeleteError("Stored file does not belong to this job.", 409);
    const cfg = sparkStoreConfig(env);
    if (!cfg) throw new GenerateOutputDeleteError("Spark storage is not configured; nothing was deleted.", 503);
    const res = await fetchImpl(`${cfg.baseUrl}/generate-jobs/${encodeURIComponent(jobId)}/${spark.index}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${cfg.key}`, "x-api-key": cfg.key },
      cache: "no-store",
    });
    if (res.ok || res.status === 404) return "spark";
    if (res.status === 405 || res.status === 501) {
      throw new GenerateOutputDeleteError(
        "The Spark file store can't erase files yet (its DELETE route isn't installed). Nothing was deleted.",
        502,
      );
    }
    throw new GenerateOutputDeleteError(`Spark file store refused the erase (HTTP ${res.status}). Nothing was deleted.`, 502);
  }

  const blobPath = parsePrivateBlobOutputRef(stored);
  const target = blobPath ?? (isPublicVercelBlobUrl(stored) ? stored : null);
  if (target) {
    const token = blobReadWriteToken(env);
    try {
      // Blob del is a no-op for missing objects.
      await delImpl(target, { token: token || undefined });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new GenerateOutputDeleteError(`Blob erase failed: ${msg.slice(0, 200)}`, 502);
    }
    return blobPath ? "private-blob" : "public-blob";
  }

  throw new GenerateOutputDeleteError(
    "This item's file is hosted outside Tolley storage, so it can't be erased here. Nothing was deleted.",
    409,
  );
}

/**
 * Erase a Spark job IN FULL: store folder (outputs, posters, temp/stray files),
 * the LTX working folder and ComfyUI files for that id. One call; the store
 * answers 200 with a report even when nothing was left, so repeats converge.
 * 404/405 mean the store doesn't have the route yet -> refuse, delete nothing.
 */
export async function eraseSparkJob(jobId: string, deps: EraseDeps = {}): Promise<{ files: number; bytes: number }> {
  const env = deps.env ?? process.env;
  const fetchImpl = deps.fetchImpl ?? fetch;
  const cfg = sparkStoreConfig(env);
  if (!cfg) throw new GenerateOutputDeleteError("Spark storage is not configured; nothing was deleted.", 503);
  const res = await fetchImpl(`${cfg.baseUrl}/generate-jobs/${encodeURIComponent(jobId)}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${cfg.key}`, "x-api-key": cfg.key },
    cache: "no-store",
  });
  if (res.status === 404 || res.status === 405 || res.status === 501) {
    throw new GenerateOutputDeleteError(
      "The Spark file store can't erase whole jobs yet (its full-delete route isn't installed). Nothing was deleted.",
      502,
    );
  }
  if (!res.ok) {
    throw new GenerateOutputDeleteError(`Spark file store refused the erase (HTTP ${res.status}). Nothing was deleted.`, 502);
  }
  const body = (await res.json().catch(() => null)) as { ok?: boolean; files?: number; bytes?: number } | null;
  if (!body || body.ok !== true) {
    throw new GenerateOutputDeleteError("Spark file store gave an unexpected answer. Nothing was deleted.", 502);
  }
  return { files: Number(body.files) || 0, bytes: Number(body.bytes) || 0 };
}

/**
 * Whole job goes: validate every stored ref first (so an unsupported/foreign
 * one refuses before anything is erased), then erase the Spark job once and each
 * Blob object. Returns one label per erase action.
 */
export async function eraseJobStorage(jobId: string, stored: string[], deps: EraseDeps = {}): Promise<string[]> {
  let sparkRefs = 0;
  for (const ref of stored) {
    const spark = parseSparkOutputRef(ref);
    if (spark) {
      if (spark.jobId !== jobId) throw new GenerateOutputDeleteError("Stored file does not belong to this job.", 409);
      sparkRefs++;
    } else if (!parsePrivateBlobOutputRef(ref) && !isPublicVercelBlobUrl(ref)) {
      throw new GenerateOutputDeleteError(
        "This item's file is hosted outside Tolley storage, so it can't be erased here. Nothing was deleted.",
        409,
      );
    }
  }
  const done: string[] = [];
  if (sparkRefs) {
    await eraseSparkJob(jobId, deps);
    done.push("spark-job");
  }
  for (const ref of stored) {
    if (!parseSparkOutputRef(ref)) done.push(await eraseStoredOutput(jobId, ref, deps));
  }
  return done;
}

export type ReferencingRow = { id: string; recipe: string; cardJson: unknown };

function projectName(row: ReferencingRow): string {
  const card = row.cardJson && typeof row.cardJson === "object" && !Array.isArray(row.cardJson)
    ? (row.cardJson as Record<string, unknown>)
    : {};
  for (const key of ["title", "name", "project_name", "project", "label"]) {
    const v = card[key];
    if (typeof v === "string" && v.trim()) return v.trim().slice(0, 80);
  }
  return "";
}

function kindLabel(recipe: string): string {
  if (recipe === BEATS_RECIPE) return "Motion 2 project";
  if (recipe === LONGFORM_RECIPE) return "longform project";
  if (recipe === LONGFORM_RUN_RECIPE) return "longform run";
  if (recipe === CINEMA_RECIPE) return "Cinema project";
  return "unfinished job";
}

export function describeReference(row: ReferencingRow): string {
  const name = projectName(row);
  return `${kindLabel(row.recipe)} ${name ? `"${name}" ` : ""}(${row.id})`;
}

export function referencedRefusal(rows: ReferencingRow[]): string {
  const list = rows.slice(0, 3).map(describeReference).join(", ");
  const more = rows.length > 3 ? ` and ${rows.length - 3} more` : "";
  return `Can't delete: this item is used by ${list}${more}. Remove it there first.`;
}

/** Escape LIKE wildcards in a job id before a contains-search. */
export function likeContains(value: string): string {
  return `%${value.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

export type GalleryDeleteJob = { id: string; status: string; recipe: string; outputUrls: string[] };

export type GalleryDeleteDb = {
  findJob(id: string): Promise<GalleryDeleteJob | null>;
  /** Saved projects (any status) or unfinished jobs whose card mentions `id`. */
  findBlockingReferences(id: string): Promise<ReferencingRow[]>;
  deleteJob(id: string): Promise<void>;
  /** Compare-and-set; returns rows updated (0 when the outputs changed underneath). */
  replaceOutputs(id: string, expected: string[], next: string[]): Promise<number>;
};

export type GalleryDeleteResult = { status: number; body: Record<string, unknown> };

const err = (status: number, error: string): GalleryDeleteResult => ({ status, body: { error } });

/**
 * Core of DELETE /api/generate/jobs/:id/outputs/:index (after auth).
 * Order: validate -> reference check -> erase files -> update/delete the row.
 * One output leaves the rest of the job (and its Spark files) alone; the whole
 * job takes its Spark folder, working files and Blob objects with it.
 * A failed erase leaves the row untouched; a retry treats already-missing
 * files as erased, so partial failures converge.
 */
export async function runGalleryOutputDelete(
  input: { id: string; rawIndex: string; total: string | null },
  deps: {
    db: GalleryDeleteDb;
    /** Erase ONE output's file (item stays in the job). */
    erase?: (jobId: string, stored: string) => Promise<string>;
    /** Erase the whole job's storage (job record goes too). */
    eraseJob?: (jobId: string, stored: string[]) => Promise<string[]>;
  },
): Promise<GalleryDeleteResult> {
  const erase = deps.erase ?? ((jobId: string, stored: string) => eraseStoredOutput(jobId, stored));
  const eraseJob = deps.eraseJob ?? ((jobId: string, stored: string[]) => eraseJobStorage(jobId, stored));
  const index = parseOutputIndex(input.rawIndex);
  if (!input.id || index == null) return err(400, "Invalid job id or output index.");

  const row = await deps.db.findJob(input.id);
  if (!row) return err(404, "Item not found (already deleted?).");
  if (isProjectRecipe(row.recipe)) return err(400, "Saved projects can't be deleted from the gallery.");
  if (row.status !== "done") return err(409, "Only finished items can be deleted.");
  if (index >= row.outputUrls.length) return err(404, "Item not found (already deleted?).");
  if (input.total != null && Number(input.total) !== row.outputUrls.length) {
    return err(409, "The library changed since this page loaded. Refresh and try again.");
  }

  let plan: OutputDeletePlan;
  try {
    plan = planOutputDelete(row, index);
  } catch (e) {
    if (e instanceof GenerateOutputDeleteError) return err(e.status, e.message);
    throw e;
  }

  const refs = await deps.db.findBlockingReferences(row.id);
  if (refs.length) return err(409, referencedRefusal(refs));

  const erased: string[] = [];
  try {
    if (plan.kind === "job") erased.push(...(await eraseJob(row.id, plan.erase)));
    else for (const stored of plan.erase) erased.push(await erase(row.id, stored));
  } catch (e) {
    if (e instanceof GenerateOutputDeleteError) return err(e.status, e.message);
    throw e;
  }

  if (plan.kind === "job") {
    await deps.db.deleteJob(row.id);
  } else if ((await deps.db.replaceOutputs(row.id, row.outputUrls, plan.nextOutputUrls)) === 0) {
    return err(409, "The item changed while deleting. Refresh and try again.");
  }

  return {
    status: 200,
    body: {
      ok: true,
      deleted: plan.kind,
      job_id: row.id,
      index,
      files_erased: erased.length,
      remaining_outputs: plan.kind === "job" ? 0 : plan.nextOutputUrls.length,
    },
  };
}
