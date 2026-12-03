// Shared by the browser preview and server validation. No spreadsheet formulas execute.
export function parseCsv(text: string, maxRows = 5000): string[][] {
  const rows: string[][] = []; let row: string[] = [], cell = "", quoted = false, ended = false;
  text = text.replace(/^\uFEFF/, "");
  const save = () => { row.push(cell.trim()); cell = ""; ended = false; };
  const line = () => { save(); if (row.some(Boolean)) rows.push(row); row = []; if (rows.length > maxRows) throw new Error(`Maximum ${maxRows} rows per file`); };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else { quoted = false; ended = true; } } else cell += c; }
    else if (c === '"' && !cell && !ended) quoted = true;
    else if (c === ',') save();
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; line(); }
    else { if (ended && c.trim()) throw new Error("Unexpected text after quoted cell"); if (!ended) cell += c; }
    if (cell.length > 20000) throw new Error("Cell is too long");
  }
  if (quoted) throw new Error("Unclosed CSV quote");
  if (cell || row.length || ended) line();
  return rows;
}
export type RegistryRow = { phone: string; listed: boolean };
export function registryLine(line: string, mode: "full" | "delta"): RegistryRow | null {
  line = line.replace(/^\uFEFF/, "").trim(); if (!line) return null;
  const cols = parseCsv(line, 1)[0];
  if (!cols) return null;
  let phone = "", listed = true;
  if (mode === "full") {
    if (cols.length === 2 && /^\d{3}$/.test(cols[0]) && /^\d{7}$/.test(cols[1])) phone = cols.join("");
    else if (cols.length === 1) phone = cols[0].replace(/[ ()+.-]/g, "");
    else throw new Error("Full lists require area-code,seven-digit-number or one phone per line");
  } else {
    // FTC flat change file: 10-digit number, timestamp, A/D. Unknown layouts fail closed.
    if (cols.length !== 3 || !/^\d{10}$/.test(cols[0]) || !/^(?:19|20)\d{2}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?$/.test(cols[1]) || !Number.isFinite(Date.parse(cols[1])) || !/^[AD]$/.test(cols[2])) throw new Error("Change lists require phone,timestamp,A or D");
    phone = cols[0]; listed = cols[2] === "A";
  }
  if (phone.length === 11 && phone[0] === "1") phone = phone.slice(1);
  if (!/^[2-9]\d{2}[2-9]\d{6}$/.test(phone)) throw new Error("Invalid US phone in registry file");
  return { phone: `+1${phone}`, listed };
}
