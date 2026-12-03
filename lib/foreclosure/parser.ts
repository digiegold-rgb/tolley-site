import { hash } from "./policy";

export type NoticeFields = Record<string, string | string[] | null>;
const patterns: Record<string, RegExp> = {
  sale_date: /(?:sale date|date of sale)\s*:\s*(\d{4}-\d{2}-\d{2})\b/i,
  sale_time: /(?:sale time|time of sale)\s*:\s*([^\n]+)/i,
  sale_place: /(?:sale place|place of sale|sale location)\s*:\s*([^\n]+)/i,
  instrument_no: /(?:instrument(?: number| no\.?)?|document (?:number|no\.?))\s*[:#]?\s*([A-Z0-9][A-Z0-9-]{4,})/i,
  grantor_names: /(?:grantor(?:s)?|borrower(?:s)?)\s*:\s*([^\n]+)/i,
  legal_description: /legal description\s*:\s*([^\n]+)/i,
  property_address: /(?:property address|street address|commonly known as)\s*:?\s*([^\n;]+)/i,
  trustee_name: /(?:successor trustee|trustee)\s*:\s*([^\n]+)/i,
  trustee_phone: /trustee phone\s*:\s*([^\n]+)/i,
  original_loan_amount: /(?:original (?:loan|principal) amount)\s*:\s*\$?([\d,]+(?:\.\d{2})?)/i,
  first_published_at: /(?:first published|first publication)\s*:\s*(\d{4}-\d{2}-\d{2})\b/i,
  case_no: /case (?:no\.?|number)\s*[:#]?\s*([A-Z0-9-]+)/i,
  plaintiff: /plaintiff\s*:\s*([^\n]+)/i,
};
export function parseNotice(raw: string) {
  const fields: NoticeFields = {};
  const evidence: { field: string; quote: string }[] = [];
  for (const [field, pattern] of Object.entries(patterns)) {
    const match = raw.match(pattern);
    fields[field] = match ? match[1].trim() : null;
    if (match) evidence.push({ field, quote: match[0] });
  }
  // Conservative prose date extraction. Conflicting dates require review.
  if (!fields.sale_date) {
    const months = ["January","February","March","April","May","June","July","August","September","October","November","December"];
    const re = /(?:sell|sale|auction)[\s\S]{0,100}?\b(?:on\s+)?(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2}),?\s+(20\d{2})\b/gi;
    const matches = [...raw.matchAll(re)];
    const dates = new Set(matches.map(m => `${m[3]}-${String(months.findIndex(x => x.toLowerCase() === m[1].toLowerCase()) + 1).padStart(2,"0")}-${m[2].padStart(2,"0")}`));
    if (dates.size === 1) { fields.sale_date = [...dates][0]; evidence.push({ field: "sale_date", quote: matches[0][0] }); }
  }
  if (typeof fields.sale_date === "string" && !validDate(fields.sale_date)) fields.sale_date = null;
  const missing = Object.entries(fields).filter(([,v]) => v === null).map(([k]) => k);
  return { fields, evidence, missing, rawHash: hash(raw), parser: "conservative_v1", needsReview: true };
}
export function validDate(s: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10) === s;
}
// Evidence must support the value as well as exist in the source. A random
// substring is not proof of an unrelated value. Dates are normalized explicitly.
export function validateExtraction(raw: string, fields: NoticeFields, evidence: { field: string; quote: string }[]) {
  const clean: NoticeFields = {};
  for (const [field, value] of Object.entries(fields)) {
    if (value === null || value === "not_stated") { clean[field] = null; continue; }
    const quotes = evidence.filter(e => e.field === field && e.quote.length > 0 && raw.includes(e.quote)).map(e => e.quote);
    const values = Array.isArray(value) ? value : [value];
    const supported = values.every(v => quotes.some(q => q.includes(v) ||
      (field === "sale_date" && parseNotice(q).fields.sale_date === v)));
    clean[field] = supported ? value : null;
  }
  return clean;
}
