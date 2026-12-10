import assert from "node:assert/strict";
import { test } from "node:test";

import {
  eraseJobStorage,
  eraseSparkJob,
  eraseStoredOutput,
  likeContains,
  planOutputDelete,
  runGalleryOutputDelete,
  type GalleryDeleteDb,
  type GalleryDeleteJob,
  type ReferencingRow,
} from "./generate-output-delete";

const ENV = { GENERATE_SPARK_STORE_URL: "https://store.example", GENERATE_SPARK_STORE_KEY: "test-secret", BLOB_READ_WRITE_TOKEN: "vercel_blob_rw_test" } as NodeJS.ProcessEnv;

function memoryDb(rows: GalleryDeleteJob[], refs: Record<string, ReferencingRow[]> = {}) {
  const map = new Map(rows.map((r) => [r.id, { ...r, outputUrls: [...r.outputUrls] }]));
  const db: GalleryDeleteDb = {
    findJob: async (id) => map.get(id) ?? null,
    findBlockingReferences: async (id) => refs[id] ?? [],
    deleteJob: async (id) => void map.delete(id),
    replaceOutputs: async (id, expected, next) => {
      const row = map.get(id);
      if (!row || JSON.stringify(row.outputUrls) !== JSON.stringify(expected)) return 0;
      row.outputUrls = next;
      return 1;
    },
  };
  return { db, map };
}

test("plan: middle still removes only that output", () => {
  const plan = planOutputDelete({ recipe: "qwen-image-edit-2511", outputUrls: ["spark:generate-jobs/j/0.png", "spark:generate-jobs/j/1.png", "blob:generate/j/2.png"] }, 1);
  assert.deepEqual(plan, { kind: "output", erase: ["spark:generate-jobs/j/1.png"], nextOutputUrls: ["spark:generate-jobs/j/0.png", "blob:generate/j/2.png"] });
});

test("plan: last output deletes the job; clip video takes its poster", () => {
  assert.equal(planOutputDelete({ recipe: "qwen-image-edit-2511", outputUrls: ["spark:generate-jobs/j/0.png"] }, 0).kind, "job");
  const clip = planOutputDelete({ recipe: "fal-wan-i2v", outputUrls: ["spark:generate-jobs/j/0.mp4", "spark:generate-jobs/j/1.png"] }, 0);
  assert.deepEqual(clip, { kind: "job", erase: ["spark:generate-jobs/j/0.mp4", "spark:generate-jobs/j/1.png"] });
  // Poster alone can be removed without touching the clip.
  assert.equal(planOutputDelete({ recipe: "fal-wan-i2v", outputUrls: ["a.mp4", "spark:generate-jobs/j/1.png"] }, 1).kind, "output");
});

test("plan: out of range is 404, blank slots refuse", () => {
  assert.throws(() => planOutputDelete({ recipe: "x", outputUrls: ["a"] }, 3), /already deleted/);
  assert.throws(() => planOutputDelete({ recipe: "x", outputUrls: ["a", "", "b"] }, 0), /blank output/);
});

test("erase: Spark DELETE with key, 404 counts as erased, missing route is a clear error", async () => {
  const calls: { url: string; method?: string; key: string | null }[] = [];
  const ok = await eraseStoredOutput("job1", "spark:generate-jobs/job1/2.png", {
    env: ENV,
    fetchImpl: async (url, init) => {
      calls.push({ url: String(url), method: init?.method, key: new Headers(init?.headers).get("x-api-key") });
      return new Response(null, { status: 404 });
    },
  });
  assert.equal(ok, "spark");
  assert.deepEqual(calls, [{ url: "https://store.example/generate-jobs/job1/2", method: "DELETE", key: "test-secret" }]);
  await assert.rejects(
    eraseStoredOutput("job1", "spark:generate-jobs/job1/0.png", { env: ENV, fetchImpl: async () => new Response(null, { status: 405 }) }),
    /can't erase files yet/,
  );
  await assert.rejects(eraseStoredOutput("other", "spark:generate-jobs/job1/0.png", { env: ENV, fetchImpl: async () => new Response(null) }), /does not belong/);
});

test("erase: private and public Blob use del with the token; foreign URLs refuse", async () => {
  const dels: unknown[] = [];
  const delImpl = (async (target: string | string[], opts?: { token?: string }) => void dels.push([target, opts?.token])) as never;
  assert.equal(await eraseStoredOutput("j", "blob:generate-jobs/j/0.png", { env: ENV, delImpl }), "private-blob");
  assert.equal(await eraseStoredOutput("j", "https://abc.public.blob.vercel-storage.com/x.png", { env: ENV, delImpl }), "public-blob");
  assert.deepEqual(dels, [["generate-jobs/j/0.png", "vercel_blob_rw_test"], ["https://abc.public.blob.vercel-storage.com/x.png", "vercel_blob_rw_test"]]);
  await assert.rejects(eraseStoredOutput("j", "https://v3.fal.media/files/x.png", { env: ENV, delImpl }), /outside Tolley storage/);
});

test("run: deletes one output, then the job when its last item goes; repeats are 404", async () => {
  const { db, map } = memoryDb([{ id: "j", status: "done", recipe: "qwen-image-edit-2511", outputUrls: ["spark:generate-jobs/j/0.png", "spark:generate-jobs/j/1.png"] }]);
  const erased: string[] = [];
  const erase = async (_: string, stored: string) => (erased.push(stored), "spark");
  const wholeJobs: string[][] = [];
  const eraseJob = async (_: string, stored: string[]) => (wholeJobs.push(stored), ["spark-job"]);
  let r = await runGalleryOutputDelete({ id: "j", rawIndex: "0", total: "2" }, { db, erase, eraseJob });
  assert.equal(r.status, 200);
  assert.equal(r.body.deleted, "output");
  assert.deepEqual(map.get("j")?.outputUrls, ["spark:generate-jobs/j/1.png"]);
  // Stale tab still thinks there are 2 outputs -> refuse, don't delete the wrong one.
  r = await runGalleryOutputDelete({ id: "j", rawIndex: "0", total: "2" }, { db, erase, eraseJob });
  assert.equal(r.status, 409);
  r = await runGalleryOutputDelete({ id: "j", rawIndex: "0", total: "1" }, { db, erase, eraseJob });
  assert.equal(r.body.deleted, "job");
  assert.equal(map.has("j"), false);
  r = await runGalleryOutputDelete({ id: "j", rawIndex: "0", total: "1" }, { db, erase, eraseJob });
  assert.equal(r.status, 404);
  // One output erases only that file; the last one erases the whole Spark job.
  assert.deepEqual(erased, ["spark:generate-jobs/j/0.png"]);
  assert.deepEqual(wholeJobs, [["spark:generate-jobs/j/1.png"]]);
});

test("full erase: one DELETE of the whole Spark job, then Blob objects; foreign refs refuse before anything is erased", async () => {
  const urls: string[] = [];
  const dels: unknown[] = [];
  const fetchImpl = (async (url: string, init?: RequestInit) => {
    urls.push(`${init?.method} ${url}`);
    return Response.json({ ok: true, files: 7, bytes: 1234 });
  }) as unknown as typeof fetch;
  const delImpl = (async (target: string) => void dels.push(target)) as never;
  const done = await eraseJobStorage("job9", ["spark:generate-jobs/job9/0.mp4", "spark:generate-jobs/job9/1.png", "blob:generate-jobs/job9/2.png"], { env: ENV, fetchImpl, delImpl });
  assert.deepEqual(done, ["spark-job", "private-blob"]);
  assert.deepEqual(urls, ["DELETE https://store.example/generate-jobs/job9"]);
  assert.deepEqual(dels, ["generate-jobs/job9/2.png"]);

  urls.length = 0; dels.length = 0;
  await assert.rejects(
    eraseJobStorage("job9", ["spark:generate-jobs/job9/0.mp4", "https://v3.fal.media/x.png"], { env: ENV, fetchImpl, delImpl }),
    /outside Tolley storage/,
  );
  await assert.rejects(eraseJobStorage("job9", ["spark:generate-jobs/other/0.mp4"], { env: ENV, fetchImpl, delImpl }), /does not belong/);
  assert.deepEqual([urls, dels], [[], []]);
});

test("full erase: store without the route (404/405) or an error refuses; success needs ok:true", async () => {
  const respond = (res: () => Response) => ({ env: ENV, fetchImpl: (async () => res()) as unknown as typeof fetch });
  await assert.rejects(eraseSparkJob("j", respond(() => new Response("{}", { status: 404 }))), /full-delete route isn't installed/);
  await assert.rejects(eraseSparkJob("j", respond(() => new Response(null, { status: 405 }))), /full-delete route isn't installed/);
  await assert.rejects(eraseSparkJob("j", respond(() => new Response(null, { status: 500 }))), /HTTP 500/);
  await assert.rejects(eraseSparkJob("j", respond(() => Response.json({ nope: true }))), /unexpected answer/);
  await assert.rejects(eraseSparkJob("j", { env: {} as NodeJS.ProcessEnv }), /not configured/);
  assert.deepEqual(await eraseSparkJob("j", respond(() => Response.json({ ok: true, files: 0, bytes: 0 }))), { files: 0, bytes: 0 });
});

test("run: index past the end is 404 even with stale total", async () => {
  const { db } = memoryDb([{ id: "j", status: "done", recipe: "x", outputUrls: ["spark:generate-jobs/j/0.png"] }]);
  const r = await runGalleryOutputDelete({ id: "j", rawIndex: "1", total: "2" }, { db, erase: async () => "spark" });
  assert.equal(r.status, 404);
});

test("run: referenced by a saved project refuses and names it; nothing erased", async () => {
  const { db, map } = memoryDb(
    [{ id: "clip", status: "done", recipe: "fal-wan-i2v", outputUrls: ["spark:generate-jobs/clip/0.mp4"] }],
    { clip: [{ id: "q1", recipe: "fal-wan-beats", cardJson: { title: "Beach reel", beats: [{ job_id: "clip" }] } }] },
  );
  let erased = 0;
  const r = await runGalleryOutputDelete({ id: "clip", rawIndex: "0", total: "1" }, { db, erase: async () => (erased++, "spark") });
  assert.equal(r.status, 409);
  assert.match(String(r.body.error), /Motion 2 project "Beach reel" \(q1\)/);
  assert.equal(erased, 0);
  assert.equal(map.has("clip"), true);
});

test("run: failed erase leaves the record untouched", async () => {
  const { db, map } = memoryDb([{ id: "j", status: "done", recipe: "x", outputUrls: ["spark:generate-jobs/j/0.png"] }]);
  const r = await runGalleryOutputDelete({ id: "j", rawIndex: "0", total: "1" }, {
    db,
    eraseJob: (jobId, stored) => eraseJobStorage(jobId, stored, { env: ENV, fetchImpl: async () => new Response(null, { status: 500 }) }),
  });
  assert.equal(r.status, 502);
  assert.equal(map.get("j")?.outputUrls.length, 1);
});

test("run: rejects bad index, running jobs and project rows", async () => {
  const { db } = memoryDb([
    { id: "run", status: "running", recipe: "x", outputUrls: ["a"] },
    { id: "proj", status: "done", recipe: "fal-cinema", outputUrls: ["a"] },
  ]);
  const erase = async () => "spark";
  assert.equal((await runGalleryOutputDelete({ id: "run", rawIndex: "9", total: null }, { db, erase })).status, 400);
  assert.equal((await runGalleryOutputDelete({ id: "run", rawIndex: "-1", total: null }, { db, erase })).status, 400);
  assert.equal((await runGalleryOutputDelete({ id: "run", rawIndex: "0", total: null }, { db, erase })).status, 409);
  assert.equal((await runGalleryOutputDelete({ id: "proj", rawIndex: "0", total: null }, { db, erase })).status, 400);
  assert.equal((await runGalleryOutputDelete({ id: "missing", rawIndex: "0", total: null }, { db, erase })).status, 404);
});

test("likeContains escapes wildcards", () => {
  assert.equal(likeContains("a_b%c"), "%a\\_b\\%c%");
});
