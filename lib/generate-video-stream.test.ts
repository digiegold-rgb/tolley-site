import assert from "node:assert/strict";
import { test } from "node:test";
import { streamSparkOutput } from "./generate-video-stream";

test("private video forwards range and streams bytes without exposing storage credentials", async () => {
  const response = await streamSparkOutput("job", "spark:generate-jobs/job/0.mp4", "bytes=0-3", true,
    { GENERATE_SPARK_STORE_URL: "https://store.example", GENERATE_SPARK_STORE_KEY: "test-secret" },
    async (_url, init) => {
      assert.equal(new Headers(init?.headers).get("range"), "bytes=0-3");
      assert.equal(new Headers(init?.headers).get("x-api-key"), "test-secret");
      return new Response(new Uint8Array([1, 2, 3, 4]), { status: 206, headers: { "content-type": "video/mp4", "content-range": "bytes 0-3/100", "content-length": "4", "accept-ranges": "bytes" } });
    });
  assert.equal(response?.status, 206);
  assert.equal(response?.headers.get("content-range"), "bytes 0-3/100");
  assert.match(response?.headers.get("content-disposition") || "", /attachment/);
  assert.equal(response?.headers.get("x-api-key"), null);
  assert.equal((await response?.arrayBuffer())?.byteLength, 4);
});

test("cross-job storage references are refused before a fetch", async () => {
  await assert.rejects(streamSparkOutput("other", "spark:generate-jobs/job/0.mp4", null, false), /does not belong/);
});
