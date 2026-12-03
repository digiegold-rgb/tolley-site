import test from "node:test";
import assert from "node:assert/strict";
import { housingContinuation } from "../lib/housing-sign-in";
test("preserves housing continuation exactly and rejects unsupported destinations",()=>{
  const good="/housing/connect?state=x%26y&code_challenge=example";
  assert.equal(housingContinuation(good),good);
  for(const invalid of ["/housing/connect/../hq","//example.com/housing/connect","https://example.com/housing/connect","/hq","/housing/connect#fragment","/housing/connect?"+ "x".repeat(8000),null,["/housing/connect"]])
    assert.equal(housingContinuation(invalid),null);
});
