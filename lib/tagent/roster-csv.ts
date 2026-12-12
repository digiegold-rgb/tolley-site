import { createHash } from "node:crypto";
import { AccessError } from "./access";
import { rosterRow, ROSTER_HEADERS, type RosterRow } from "./roster-policy";

/** RFC4180-style CSV, including escaped quotes and embedded newlines. */
export function parseRosterCsv(input: string, now = new Date()) {
  if (Buffer.byteLength(input) > 8_000_000) throw new AccessError(413, "CSV exceeds 8 MB");
  const csv = input.replace(/^\uFEFF/, "");
  const lines: string[][] = []; let row: string[] = [], cell = "", quoted = false, closed = false;
  const pushCell = () => { row.push(cell); cell = ""; closed = false; };
  const pushRow = () => { pushCell(); if (row.some(v => v.trim())) lines.push(row); row = []; if(lines.length > 20001) throw new AccessError(400,"Maximum 20,000 roster rows"); };
  for (let i=0;i<csv.length;i++) {
    const ch=csv[i];
    if (quoted) { if(ch==='"') { if(csv[i+1]==='"'){cell+='"';i++;} else {quoted=false;closed=true;} } else cell+=ch; continue; }
    if (ch==='"') { if(cell || closed) throw new AccessError(400,"Invalid CSV quoting"); quoted=true; }
    else if(ch===',') pushCell();
    else if(ch==='\n'||ch==='\r') { if(ch==='\r' && csv[i+1]==='\n')i++;pushRow(); }
    else { if(closed) throw new AccessError(400,"Unexpected characters after quoted CSV field");cell+=ch; }
  }
  if(quoted)throw new AccessError(400,"Unclosed CSV quote");
  if(cell||row.length||closed)pushRow();
  const headers=lines.shift()?.map(v=>v.trim().toLowerCase());
  if(!headers || headers.length!==ROSTER_HEADERS.length || new Set(headers).size!==headers.length || headers.some(h=>!ROSTER_HEADERS.includes(h))) throw new AccessError(400,`Required CSV headers: ${ROSTER_HEADERS.join(",")}`);
  if(!lines.length) throw new AccessError(400,"Roster must contain at least one record");
  const records: RosterRow[]=[];const licenses=new Set<string>();const emails=new Map<string,number>();
  for(const [index,values] of lines.entries()) {
    if(values.length!==headers.length)throw new AccessError(400,`Row ${index+2}: wrong number of columns`);
    const parsed=rosterRow.safeParse(Object.fromEntries(headers.map((h,i)=>[h,values[i]])));
    if(!parsed.success)throw new AccessError(400,`Row ${index+2}: ${parsed.error.issues.map(i=>i.path.join(".")+": "+i.message).join("; ")}`);
    const record=parsed.data; if(new Date(record.last_updated)>now)throw new AccessError(400,`Row ${index+2}: last_updated cannot be in the future`);
    const key=`${record.license_state}:${record.license_number}`;
    if(licenses.has(key))throw new AccessError(400,`Row ${index+2}: duplicate state and license number`);
    licenses.add(key);emails.set(record.email,(emails.get(record.email)??0)+1);records.push(record);
  }
  return {records,checksum:createHash("sha256").update(csv).digest("hex"),duplicateEmails:[...emails.values()].filter(n=>n>1).length};
}
