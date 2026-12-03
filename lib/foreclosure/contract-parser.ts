import { validDate } from "./parser";
export function contractDates(raw: string): Record<string, string | null> {
  const months = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
  const out: Record<string, string | null> = {};
  for (const [field, label] of Object.entries({ contract_date: "(?:contract|effective) date", inspection_deadline: "inspection (?:deadline|date)", appraisal_deadline: "appraisal (?:deadline|date)", closing_date: "closing (?:date|deadline)" })) {
    const re = new RegExp(`\\b${label}\\s*[:\\-]\\s*(\\d{4}-\\d{2}-\\d{2}|\\d{1,2}/\\d{1,2}/20\\d{2}|(?:${months.join("|")})\\s+\\d{1,2},?\\s+20\\d{2})`, "gi");
    const matches = [...raw.matchAll(re)].map(m => {
      let d = m[1]; const numeric = d.match(/^(\d{1,2})\/(\d{1,2})\/(20\d{2})$/), prose = d.match(/^(\w+)\s+(\d{1,2}),?\s+(20\d{2})$/);
      if (numeric) d = `${numeric[3]}-${numeric[1].padStart(2, "0")}-${numeric[2].padStart(2, "0")}`;
      if (prose) d = `${prose[3]}-${String(months.indexOf(prose[1].toLowerCase()) + 1).padStart(2, "0")}-${prose[2].padStart(2, "0")}`;
      return validDate(d) ? d : null;
    });
    const unique = [...new Set(matches)]; out[field] = unique.length === 1 ? unique[0] : null;
  }
  return out;
}
