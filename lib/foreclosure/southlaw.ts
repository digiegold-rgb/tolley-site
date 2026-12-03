import { getDocumentProxy } from "unpdf";
import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { addressKey, hash, PipelineError, scoreOpportunity, terminalStages } from "./policy";
import { event, json, transaction } from "./store";
import { validDate } from "./parser";

export const SOUTHLAW_URL = "https://www.southlaw.com/app/uploads/report/Sales_Report_MO.pdf";
export function robotsAllowReport(text: string) {
  const groups: { agents: string[]; rules: { allow: boolean; path: string }[] }[] = [];
  let group = { agents: [] as string[], rules: [] as { allow: boolean; path: string }[] };
  let directives = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.split("#")[0].trim(), field = line.match(/^(user-agent|allow|disallow):\s*(.*)$/i);
    if (!field) continue;
    const name = field[1].toLowerCase(), value = field[2].trim();
    if (name === "user-agent") {
      if (directives) { groups.push(group); group = { agents: [], rules: [] }; directives = false; }
      group.agents.push(value.toLowerCase());
    } else if (group.agents.length) { directives = true; if (value) group.rules.push({ allow: name === "allow", path: value }); }
  }
  groups.push(group);
  const agent = "tolleyforeclosuremonitor/1.0", path = new URL(SOUTHLAW_URL).pathname;
  const score = (g: typeof group) => Math.max(-1, ...g.agents.map(a => a === "*" ? 0 : agent.startsWith(a) ? a.length : -1));
  const specificity = Math.max(...groups.map(score));
  if (specificity < 0) return false; // Unexpected policy needs review.
  const rules = groups.filter(g => score(g) === specificity).flatMap(g => g.rules).filter(r => {
    const end = r.path.endsWith("$"), pattern = (end ? r.path.slice(0, -1) : r.path).split("*").map(s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".*");
    return new RegExp(`^${pattern}${end ? "$" : ""}`).test(path);
  }).sort((a, b) => b.path.replace(/[*$]/g, "").length - a.path.replace(/[*$]/g, "").length || Number(b.allow) - Number(a.allow));
  return rules[0]?.allow ?? true;
}
export type SaleReportRow = { county: string; address: string; city: string; zip: string; originalDate: string; saleDate: string; saleTime: string; continued: boolean; openingBid: string | null; saleCity: string; file: string; caseNo: string | null; raw: string; page: number };
type Item = { text: string; x: number; y: number };
const counties = new Set(["Jackson", "Clay", "Platte"]);
function dateValue(value: string) {
  const m = value.match(/^(\d{1,2})\/(\d{1,2})\/(20\d{2})$/);
  const d = m ? `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}` : "";
  if (!validDate(d)) throw new PipelineError("Invalid sale-report date"); return d;
}
export function parseReportPages(pages: Item[][]) {
  const rows: SaleReportRow[] = []; let county = "", reportDate = "";
  for (const [index, items] of pages.entries()) {
    const text = items.map(i => i.text).join(" ");
    if (!text.includes("Foreclosure Sales Report: Missouri")) throw new PipelineError("Unexpected report title");
    const reported = text.match(/Information Reported as of:\s*(\d{1,2}\/\d{1,2}\/20\d{2})/);
    if (!reported) throw new PipelineError("Report date is missing");
    const d = dateValue(reported[1]); if (reportDate && d !== reportDate) throw new PipelineError("Report pages disagree on publication date"); reportDate = d;
    const headers = ["Property Address", "Property City", "Property Zip", "Sale Date", "Sale Time", "Continued Date/Time", "Opening Bid", "Sale Location(City)", "Civil Case No.", "Firm File#"];
    const heads = headers.map(h => items.find(i => i.text === h));
    if (heads.some(x => !x)) throw new PipelineError("Report columns changed; review the adapter");
    const xs = heads.map(x => x!.x), top = Math.min(...heads.map(x => x!.y));
    const lines = new Map<number, Item[]>();
    for (const item of items.filter(i => i.y < top - 2 && i.y > 40 && i.text.trim())) {
      const y = Math.round(item.y * 2) / 2; lines.set(y, [...(lines.get(y) || []), item]);
    }
    for (const [, line] of [...lines].sort((a, b) => b[0] - a[0])) {
      line.sort((a, b) => a.x - b.x);
      if (line[0].x < xs[0] - 10) { county = line.map(i => i.text).join(" ").trim(); continue; }
      if (!counties.has(county)) continue;
      const cols = xs.map((x, c) => line.filter(i => i.x >= x - 2 && (c === xs.length - 1 || i.x < xs[c + 1] - 2)).map(i => i.text).join(" ").trim());
      if (!/^\d/.test(cols[0]) || !cols[1] || !/^\d{5}(?:-\d{4})?$/.test(cols[2]) || !/^\d{4,10}$/.test(cols[9])) throw new PipelineError(`Unrecognized ${county} row on report page ${index + 1}; no partial import`);
      const originalDate = dateValue(cols[3]), continued = cols[5] !== "N/A";
      const cm = cols[5].match(/^(\d{1,2}\/\d{1,2}\/20\d{2})\s+(\d{1,2}:\d{2}\s*[AP]M)$/);
      if (continued && !cm) throw new PipelineError("Unrecognized continued sale date/time");
      const saleDate = continued ? dateValue(cm![1]) : originalDate, saleTime = (continued ? cm![2] : cols[4]).replace(/\s/g, "");
      if (!/^(?:[1-9]|1[0-2]):[0-5]\d[AP]M$/.test(saleTime)) throw new PipelineError("Unrecognized sale time");
      rows.push({ county, address: cols[0], city: cols[1], zip: cols[2], originalDate, saleDate, saleTime, continued, openingBid: cols[6] === "N/A" ? null : cols[6], saleCity: cols[7], caseNo: cols[8] || null, file: cols[9], raw: `${county}\n${headers.join(" | ")}\n${cols.join(" | ")}`, page: index + 1 });
    }
  }
  if (!rows.length || rows.length > 500) throw new PipelineError("Unexpected report coverage; no records were imported");
  const keys = rows.map(r => `${r.file}:${addressKey(`${r.address}, ${r.city} MO ${r.zip}`)}`);
  if (new Set(keys).size !== keys.length) throw new PipelineError("Duplicate report identity; review before import");
  return { reportDate, rows };
}
export async function readSouthlawPdf(bytes: Uint8Array) {
  if (bytes.byteLength > 8_000_000 || Buffer.from(bytes.subarray(0, 5)).toString() !== "%PDF-") throw new PipelineError("Invalid or oversized report PDF");
  const pdf = await getDocumentProxy(bytes, { maxImageSize: 1000000 });
  if (pdf.numPages > 30) throw new PipelineError("Report has too many pages");
  const pages: Item[][] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i), content = await page.getTextContent();
    pages.push(content.items.filter(i => "str" in i && i.str.trim()).map(i => { const t = i as { str: string; transform: number[] }; return { text: t.str, x: t.transform[4], y: t.transform[5] }; }));
  }
  return parseReportPages(pages);
}
async function boundedFetch(url: string, max: number, accept: string) {
  const r = await fetch(url, { headers: { "User-Agent": "TolleyForeclosureMonitor/1.0 (+https://www.tolley.io)", Accept: accept }, redirect: "error", signal: AbortSignal.timeout(25000), cache: "no-store" });
  if (!r.ok || !r.body) throw new PipelineError(`Public report source returned ${r.status}`);
  const reader = r.body.getReader(); const chunks: Uint8Array[] = []; let length = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; length += value.length; if (length > max) { await reader.cancel(); throw new PipelineError("Source response is too large"); } chunks.push(value); }
  return Buffer.concat(chunks);
}
export async function fetchSouthlawReport() {
  // Fixed public source only. Never fetch a URL supplied by a notice or uploaded file.
  const robots = (await boundedFetch("https://www.southlaw.com/robots.txt", 150000, "text/plain")).toString();
  if (!robotsAllowReport(robots)) throw new PipelineError("Source robots policy requires review; collection paused");
  const bytes = await boundedFetch(SOUTHLAW_URL, 8_000_000, "application/pdf");
  const report = await readSouthlawPdf(new Uint8Array(bytes));
  const age = Date.now() - new Date(report.reportDate).getTime();
  if (age > 4 * 86400000 || age < -86400000) throw new PipelineError("Source report is stale or future dated; collection paused");
  return { ...report, pdfHash: createHash("sha256").update(bytes).digest("hex") };
}
export async function importSouthlawReport(report: Awaited<ReturnType<typeof fetchSouthlawReport>>, actor = "system:foreclosure-collector") {
  let created = 0, changed = 0, unchanged = 0, missing = 0;
  const seen: string[] = [];
  for (const r of report.rows) {
    seen.push(hash(["southlaw_sales_report", r.file, addressKey(`${r.address}, ${r.city} MO ${r.zip}`)]));
    const result = await transaction(async tx => {
      const address = `${r.address}, ${r.city} MO ${r.zip}`;
      const noticeKey = hash(["southlaw_sales_report", r.file, addressKey(address)]);
      const rawHash = hash(r.raw), sourceUrl = `${SOUTHLAW_URL}#page=${r.page}`;
      const fields = { property_address: address, sale_date: r.saleDate, original_sale_date: r.originalDate, sale_time: r.saleTime, sale_place_city: r.saleCity, continued: r.continued, opening_bid: r.openingBid, case_no: r.caseNo, trustee_file: r.file, trustee_name: "SouthLaw, P.C.", grantor_names: null, legal_description: null, instrument_no: null, original_loan_amount: null, source_kind: "trustee_sale_report", full_notice_available: false };
      const evidence = { reportDate: report.reportDate, pdfHash: report.pdfHash, page: r.page, quote: r.raw, limits: "Published sale listing, not the full legal notice. Opening bid is not payoff. Owner and legal description not supplied." };
      const old = await tx.foreclosureNotice.findUnique({ where: { noticeKey }, include: { pipeline: true } });
      if (old) {
        if (old.rawHash === rawHash) {
          await tx.foreclosureNotice.update({ where: { id: old.id }, data: { evidence, ...(old.status === "not_in_latest_report" ? { status: "needs_review" } : {}) } });
          return "unchanged";
        }
        await tx.foreclosureNoticeRevision.upsert({ where: { noticeId_rawHash: { noticeId: old.id, rawHash } }, create: { noticeId: old.id, rawHash, rawText: r.raw, sourceUrl }, update: {} });
        await tx.foreclosureNotice.update({ where: { id: old.id }, data: { rawHash, rawText: r.raw, fields: json(fields), evidence, saleDate: new Date(r.saleDate), status: "needs_review" } });
        if (!terminalStages.includes(old.pipeline.stage)) {
          await tx.leadPipeline.update({ where: { id: old.pipelineId }, data: { saleDate: new Date(r.saleDate) } });
          await tx.pipelineTouch.updateMany({ where: { pipelineId: old.pipelineId, status: "approved" }, data: { status: "draft", approvedBy: null, approvedAt: null, contentHash: null } });
        }
        await event(tx, old.pipeline, actor, "sale_report_changed", { noticeId: old.id, priorSaleDate: old.saleDate, reportedSaleDate: r.saleDate, ...evidence });
        return "changed";
      }
      const saleDate = new Date(r.saleDate), score = scoreOpportunity(saleDate, null);
      const p = await tx.leadPipeline.create({ data: { dedupeKey: `notice:${noticeKey}`, sourceType: "trustee_sale_report", sourceRefId: noticeKey, propertyAddress: address, saleDate, priorityScore: score.score, scoreFactors: json(score.factors) } });
      const n = await tx.foreclosureNotice.create({ data: { noticeKey, pipelineId: p.id, source: "southlaw_sales_report", sourceUrl, state: "MO", county: r.county, rawText: r.raw, rawHash, fields: json(fields), evidence, saleDate, revisions: { create: { rawHash, rawText: r.raw, sourceUrl } } } });
      await tx.pipelineSource.create({ data: { pipelineId: p.id, kind: "foreclosure_notice", refId: n.id } });
      await event(tx, p, actor, "sale_report_collected", { noticeId: n.id, ...evidence }); return "created";
    });
    if (result === "created") created++; else if (result === "changed") changed++; else unchanged++;
  }
  // Absence needs review; it is never interpreted as a cancellation or completed sale.
  const absent = await prisma.foreclosureNotice.findMany({ where: { source: "southlaw_sales_report", noticeKey: { notIn: seen }, status: { not: "not_in_latest_report" }, pipeline: { stage: { notIn: terminalStages } } }, select: { id: true } });
  for (const n of absent) await transaction(async tx => {
    const old = await tx.foreclosureNotice.findUniqueOrThrow({ where: { id: n.id }, include: { pipeline: true } });
    if (old.status === "not_in_latest_report") return;
    await tx.foreclosureNotice.update({ where: { id: n.id }, data: { status: "not_in_latest_report" } });
    await tx.pipelineTouch.updateMany({ where: { pipelineId: old.pipelineId, status: "approved" }, data: { status: "draft", approvedAt: null, approvedBy: null, contentHash: null } });
    await event(tx, old.pipeline, actor, "sale_report_listing_missing", { noticeId: n.id, reportDate: report.reportDate, meaning: "Absent from latest report; sale outcome unknown. Verify current source before outreach." });
    missing++;
  });
  return { created, changed, unchanged, missing, reportDate: report.reportDate, counties: [...counties], source: SOUTHLAW_URL };
}
