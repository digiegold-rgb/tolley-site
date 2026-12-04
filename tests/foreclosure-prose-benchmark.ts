/** Private real-notice corpus; never imports contacts or connects to a database. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseNotice, validateExtraction } from "../lib/foreclosure/parser";
import { hash } from "../lib/foreclosure/policy";

type Notice = { id: string; text: string; textHash: string; expected: Record<string, string | null> };
const path = process.env.NOTICE_CORPUS;
assert(path, "Set NOTICE_CORPUS to the private, independently annotated JSON corpus");
const corpus = JSON.parse(readFileSync(path, "utf8")) as { sourcePdfSha256: string; notices: Notice[] };
assert(corpus.notices.length >= 10 && corpus.notices.length <= 20);
const normalize = (v: unknown) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().replace(/[,;.]$/, "") : v;
const totals = { notices: corpus.notices.length, fields: 0, correct: 0, stated: 0, statedCorrect: 0, absent: 0, absentCorrect: 0, unsupported: 0 };
const fields: Record<string, { total: number; correct: number }> = {};
const mismatches: { id: string; field: string; kind: string }[] = [];
for (const n of corpus.notices) {
  assert.equal(hash(n.text), n.textHash, `Corpus text changed: ${n.id}`);
  const p = parseNotice(n.text);
  assert(p.needsReview, "No notice can verify or approve itself");
  assert(p.evidence.every(e => n.text.includes(e.quote)), "Evidence must be an original substring");
  const supported = validateExtraction(n.text, p.fields, p.evidence);
  for (const [field, expected] of Object.entries(n.expected)) {
    const actual = p.fields[field], same = normalize(actual) === normalize(expected);
    const f = fields[field] ||= { total: 0, correct: 0 }; f.total++; totals.fields++;
    if (same) { f.correct++; totals.correct++; }
    if (expected === null) { totals.absent++; if (same) totals.absentCorrect++; }
    else { totals.stated++; if (same) totals.statedCorrect++; }
    if (actual !== null && supported[field] === null) totals.unsupported++;
    if (!same) mismatches.push({ id: n.id, field, kind: actual === null ? "missed" : expected === null ? "invented" : "incorrect" });
  }
}
console.log(JSON.stringify({ ...totals, fieldResults: fields, mismatches, pdfSha256: corpus.sourcePdfSha256, scope: "Historical prose notices; layout-normalized, not OCR, not a blind holdout; no production writes or outreach" }, null, 2));
assert.equal(mismatches.length, 0, "Notice benchmark has mismatches");
assert.equal(totals.unsupported, 0, "Extracted fields must survive proposal evidence validation");
