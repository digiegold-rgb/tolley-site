import { hash } from "./policy";

export type NoticeFields = Record<string, string | string[] | null>;
type Candidate = { value: string; quote: string };
const fieldNames = ["sale_date", "sale_time", "sale_place", "instrument_no", "grantor_names", "legal_description", "property_address", "trustee_name", "trustee_phone", "original_loan_amount", "first_published_at", "case_no", "plaintiff"];
const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const datePattern = `(?:\\d{4}-\\d{2}-\\d{2}|\\d{1,2}/\\d{1,2}/\\d{4}|(?:${months.join("|")})\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+\\d{4})`;
const timePattern = "(?:[1-9]|1[0-2]):[0-5]\\d\\s*[ap]\\.?m\\.?";
const collapse = (s: string) => s.replace(/\s+/g, " ").trim();
const trimPunctuation = (s: string) => collapse(s).replace(/[,;.]$/, "").trim();

export function validDate(s: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
}
export function noticeDate(value: string): string | null {
  const text = collapse(value);
  if (validDate(text)) return text;
  const numeric = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  const named = text.match(new RegExp(`^(${months.join("|")}) (\\d{1,2})(?:st|nd|rd|th)?,? (\\d{4})$`, "i"));
  const date = numeric ? `${numeric[3]}-${numeric[1].padStart(2, "0")}-${numeric[2].padStart(2, "0")}` : named ? `${named[3]}-${String(months.findIndex(m => m.toLowerCase() === named[1].toLowerCase()) + 1).padStart(2, "0")}-${named[2].padStart(2, "0")}` : "";
  return validDate(date) ? date : null;
}
function timeValue(s: string) { return collapse(s).replace(/\./g, "").replace(/\s*([ap])m$/i, (_, ap: string) => ` ${ap.toUpperCase()}M`); }

// Match across newspaper line wraps while retaining offsets into ORIGINAL text.
// Evidence is always an exact source substring, never reconstructed prose.
function sourceView(raw: string) {
  let text = ""; const offsets: number[] = [];
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] === "\u00ad") { if (raw[i + 1] === "\r") i++; if (raw[i + 1] === "\n") i++; continue; }
    const ch = /\s/.test(raw[i]) ? " " : raw[i];
    if (ch === " " && text.endsWith(" ")) continue;
    text += ch; offsets.push(i);
  }
  return { text, quote: (start: number, length: number) => raw.slice(offsets[start], offsets[start + length - 1] + 1) };
}

export function parseNotice(raw: string) {
  const candidates = new Map<string, Candidate[]>();
  const { text, quote } = sourceView(raw);
  function add(field: string, value: string | null, evidence: string) {
    if (value && !/^(?:not[_ ]stated|unknown|not provided|n\/a|none)$/i.test(value.trim())) candidates.set(field, [...(candidates.get(field) || []), { value: collapse(value), quote: evidence }]);
  }
  function match(field: string, pattern: RegExp, transform = trimPunctuation) {
    for (const m of text.matchAll(pattern)) add(field, transform(m[1]), quote(m.index!, m[0].length));
  }
  // Labels must start a line. Disagreeing facts produce null, not first-match wins.
  const labels: Record<string, string> = {
    sale_date: "sale date|date of sale", sale_time: "sale time|time of sale", sale_place: "sale place|place of sale|sale location",
    grantor_names: "grantors?|borrowers?", legal_description: "legal description", property_address: "property address|street address",
    trustee_name: "successor trustee|trustee", trustee_phone: "trustee phone", original_loan_amount: "original (?:loan|principal) amount",
    first_published_at: "first published|first publication", case_no: "case (?:no\\.?|number)", plaintiff: "plaintiff",
  };
  for (const [field, label] of Object.entries(labels)) {
    for (const m of raw.matchAll(new RegExp(`^[ \\t]*(?:${label})[ \\t]*:[ \\t]*([^\\r\\n]+)`, "gim"))) {
      const value = m[1].trim();
      add(field, field.endsWith("_date") || field === "first_published_at" ? noticeDate(value) : field === "original_loan_amount" ? value.replace(/^\$/, "") : value, m[0]);
    }
  }
  // Anchor to the sale undertaking, not deed/recording dates near the title.
  const sale = new RegExp(`\\bwill\\s+on\\s+(?:(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday),?\\s+)?(${datePattern})([\\s\\S]{0,1800}?)(?:sell|offer)\\s+at\\s+public\\s+(?:venue|vendue|auction)`, "gi");
  for (const m of text.matchAll(sale)) {
    add("sale_date", noticeDate(m[1]), quote(m.index!, m[0].length));
    const timing = m[2];
    const exact = [...timing.matchAll(new RegExp(`(?:more\\s+(?:specifically|particularly)|at(?:\\s+about)?|at\\s+the\\s+hour\\s+of)\\s*(${timePattern})`, "gi"))];
    for (const t of exact) add("sale_time", timeValue(t[1]), quote(m.index!, m[0].length));
    const place = timing.match(/\bat\s+((?:the\s+)?(?:north|south|east|west|front|rear|main|courthouse|court house)[\s\S]+?)\s*,?\s*$/i);
    if (place) add("sale_place", trimPunctuation(place[1]), quote(m.index!, m[0].length));
  }
  // Another common ordering puts the auction place before the sale date.
  const auction = new RegExp(`\\bsell\\b[^;]{0,160}?\\bat public auction\\b([^;]{0,650}?)\\bon\\s+(${datePattern})([^;]{0,100})`, "gi");
  for (const m of text.matchAll(auction)) {
    if (/\b(?:recorded|deed of trust)\b/i.test(m[1])) continue;
    add("sale_date", noticeDate(m[2]), quote(m.index!, m[0].length));
    const time = m[3].match(new RegExp(`^,?\\s+at\\s+(${timePattern})`, "i"));
    if (time) add("sale_time", timeValue(time[1]), quote(m.index!, m[0].length));
    const place = m[1].match(/\bat\s+((?:the\s+)?(?:north|south|east|west|front|rear|main|courthouse|court house)[\s\S]+?)\s*,?\s*$/i);
    if (place) add("sale_place", trimPunctuation(place[1]), quote(m.index!, m[0].length));
  }
  // Original deed recording, excluding later modification/judgment instruments.
  const execution = text.match(/\b(?:deed of trust|trust deed)\s+executed by\s+([\s\S]{1,600}?)\s*,?\s+dated\s+/i);
  if (execution) {
    add("grantor_names", trimPunctuation(execution[1]), quote(execution.index!, execution[0].length));
    const start = execution.index! + execution[0].length;
    const recording = text.slice(start).match(/\brecorded\b[\s\S]{0,250}?\b(?:instrument|document)(?:\s+(?:number|no\.?))?\s*[:#]?\s*((?=[A-Z0-9-]*\d)[A-Z0-9][A-Z0-9-]{4,})\b/i);
    if (recording) add("instrument_no", recording[1], quote(start + recording.index!, recording[0].length));
  }
  if (!candidates.has("instrument_no")) match("instrument_no", /\b(?:instrument(?:\s+(?:number|no\.?))?|document\s+(?:number|no\.?))\s*[:#]?\s*((?=[A-Z0-9-]*\d)[A-Z0-9][A-Z0-9-]{4,})\b/gi);
  match("property_address", /\b(?:commonly known as|purported property addresses?|which has the address of|known and numbered as)\s*:?\s*(\d[^;]{4,220}?\b(?:MO|Missouri|KS|Kansas),?\s+\d{5}(?:-\d{4})?)/gi);
  // Signatures, not the generic phrase "undersigned successor trustee".
  for (const m of raw.matchAll(/^([^\r\n]{2,110})\r?\n[ \t]*SUCCESSOR TRUSTEE[ \t]*$/gim)) add("trustee_name", trimPunctuation(m[1]), m[0]);
  for (const m of raw.matchAll(/^([^\r\n]{2,110}),[ \t]*Successor Trustee[ \t]*$/gim)) add("trustee_name", trimPunctuation(m[1]), m[0]);
  for (const m of raw.matchAll(/^By:[ \t]*([^\r\n]*\bLaw Firm[^\r\n]*)$/gim)) add("trustee_name", trimPunctuation(m[1]), m[0]);
  for (const m of raw.matchAll(/^(?:Phone:[ \t]*)?(\(?\d{3}\)?[ /.-]\d{3}[‑–-]\d{4})[ \t]*$/gm)) add("trustee_phone", m[1], m[0]);
  match("first_published_at", new RegExp(`(?:Publication\\s+(?:Start:|commences)|first\\s+published(?:\\s+on)?[: ]+)\\s*(${datePattern})`, "gi"), value => noticeDate(value) || "");
  match("original_loan_amount", /\boriginal (?:principal|loan)(?: amount)?(?: of)?\s*:?\s*\$([\d,]+(?:\.\d{2})?)/gi);
  match("case_no", /\b(?:case|cause)\s+(?:no\.?|number)\s*[:#]?\s*([A-Z0-9][A-Z0-9‑-]{4,})\b/gi);
  match("legal_description", /(?:to\s+wit\s*[:,;]|highest bidder for cash\s*:)\s*([\s\S]{10,9000}?)(?=\s+to satisfy\b|\s+Together with all improvements\b|\s+Substitute Trustee Corporation\b|\s+which has the address of\b)/gi, collapse);
  const fields: NoticeFields = {}, evidence: { field: string; quote: string }[] = [], conflicts: string[] = [];
  for (const name of fieldNames) {
    const rows = candidates.get(name) || [];
    const values = [...new Set(rows.map(r => r.value))];
    fields[name] = values.length === 1 ? values[0] : null;
    if (values.length > 1) conflicts.push(name);
    for (const row of rows) evidence.push({ field: name, quote: row.quote });
  }
  return { fields, evidence, missing: fieldNames.filter(k => fields[k] === null), conflicts, rawHash: hash(raw), parser: "missouri_prose_v2", needsReview: true };
}

export function validateExtraction(raw: string, fields: NoticeFields, evidence: { field: string; quote: string }[]) {
  const clean: NoticeFields = {};
  for (const [field, value] of Object.entries(fields)) {
    if (value === null || value === "not_stated") { clean[field] = null; continue; }
    const quotes = evidence.filter(e => e.field === field && e.quote.length > 0 && raw.includes(e.quote)).map(e => e.quote);
    const values = Array.isArray(value) ? value : [value];
    const supported = values.every(v => quotes.some(q => sourceView(q).text.includes(sourceView(v).text) ||
      ((field === "sale_date" || field === "first_published_at") && parseNotice(q).fields[field] === v) ||
      (field === "sale_time" && parseNotice(q).fields.sale_time === v)));
    clean[field] = supported ? value : null;
  }
  return clean;
}
