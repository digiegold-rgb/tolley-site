import { prisma } from "@/lib/prisma";
import { parseCsv } from "./files";
import { addressKey, hash, normalizePhone, PipelineError, terminalStages } from "./policy";
import { event, json, transaction } from "./store";

const headerKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
type Candidate = { row: number; address: string; owner: string; phones: string[]; pipelineId: string | null; reason: string };
const addressAliases = ["propertyaddress", "propertyaddressfull", "address", "situsaddress"];
const aliases = { city: ["propertycity", "city", "situscity"], state: ["propertystate", "state", "situsstate"], zip: ["propertyzip", "propertyzipcode", "zip", "zipcode", "situszip"] };
function completeAddress(s: string) { return /^\d/.test(s) && /\b(?:MO|KS)\s+\d{5}(?:-\d{4})?\s*$/i.test(s); }
export function propstreamRows(csvText: string): Omit<Candidate, "pipelineId" | "reason">[] {
  const [header, ...rows] = parseCsv(csvText, 2001); if (!header || !rows.length) throw new PipelineError("CSV needs a header and at least one data row", 400);
  const keys = header.map(headerKey); if (new Set(keys).size !== keys.length) throw new PipelineError("Duplicate column headers are ambiguous", 400);
  const find = (names: string[]) => keys.findIndex(k => names.includes(k));
  const ai = find(addressAliases); if (ai < 0) throw new PipelineError("Include a Property Address column", 400);
  const phoneCols = keys.map((k, i) => /^(?:owner\d*)?(?:phone|phonenumber|mobile|mobilephone|landline)\d*$/.test(k) ? i : -1).filter(i => i >= 0);
  if (!phoneCols.length) throw new PipelineError("Include Phone, Phone 1, or Owner Phone columns", 400);
  const get = (r: string[], names: string[]) => r[find(names)] || "";
  return rows.map((r, i) => {
    if (r.length !== header.length) throw new PipelineError(`Row ${i + 2} has the wrong number of columns`, 400);
    let address = r[ai];
    if (!completeAddress(address)) address = [address, get(r, aliases.city), [get(r, aliases.state), get(r, aliases.zip)].filter(Boolean).join(" ")].filter(Boolean).join(", ");
    const owner = get(r, ["ownername", "owner1fullname", "owner1name"]) || [get(r, ["owner1firstname", "ownerfirstname"]), get(r, ["owner1lastname", "ownerlastname"])].filter(Boolean).join(" ");
    const phones = [...new Set(phoneCols.map(c => r[c]).filter(Boolean).map(v => { try { return normalizePhone(v); } catch { throw new PipelineError(`Row ${i + 2} has an invalid phone`, 400); } }))];
    return { row: i + 2, address, owner, phones };
  });
}
export async function previewPropstream(text: string, fileName: string, actor: string) {
  const rows = propstreamRows(text);
  const opportunities = await prisma.leadPipeline.findMany({ where: { mergedIntoId: null, stage: { notIn: terminalStages } }, select: { id: true, propertyAddress: true, ownerName: true, verifiedAt: true } });
  const candidates: Candidate[] = rows.map(r => {
    const matches = completeAddress(r.address) ? opportunities.filter(p => p.propertyAddress && completeAddress(p.propertyAddress) && addressKey(p.propertyAddress) === addressKey(r.address)) : [];
    const p = matches.length === 1 ? matches[0] : null;
    const conflict = p?.verifiedAt && p.ownerName && r.owner && headerKey(p.ownerName) !== headerKey(r.owner);
    return { ...r, pipelineId: p && !conflict && r.phones.length ? p.id : null, reason: conflict ? "Owner name conflicts with verified contact" : !r.phones.length ? "No phone supplied" : matches.length > 1 ? "Multiple opportunities match; review manually" : !p ? "No unique complete address match" : "Exact address match; phones remain unverified" };
  });
  return prisma.pipelineImportBatch.create({ data: { actor, kind: "propstream", fileName: fileName.slice(0, 200), fileHash: hash(text), payload: json(candidates) } });
}
export async function commitPropstream(id: string, actor: string, selectedRows: number[]) {
  return transaction(async tx => {
    const batch = await tx.pipelineImportBatch.findUnique({ where: { id } });
    if (!batch || batch.actor !== actor || batch.kind !== "propstream") throw new PipelineError("Import preview not found", 404);
    if (batch.status === "committed") {
      const prior = batch.result as { selectedRows?: number[] };
      if (JSON.stringify(prior.selectedRows) !== JSON.stringify([...selectedRows].sort((a, b) => a - b))) throw new PipelineError("This preview was committed with a different selection; create a new preview");
      return batch.result;
    }
    if (batch.status !== "preview") throw new PipelineError("Import is not ready");
    const rows = batch.payload as unknown as Candidate[], selected = new Set(selectedRows);
    if (!selected.size || selected.size > 2000 || selected.size !== selectedRows.length || [...selected].some(n => !rows.some(r => r.row === n && r.pipelineId))) throw new PipelineError("Select only matched preview rows", 400);
    let imported = 0;
    for (const r of rows.filter(r => selected.has(r.row))) {
      const p = await tx.leadPipeline.findUniqueOrThrow({ where: { id: r.pipelineId! } });
      if (terminalStages.includes(p.stage) || !p.propertyAddress || addressKey(p.propertyAddress) !== addressKey(r.address) || (p.verifiedAt && p.ownerName && r.owner && headerKey(p.ownerName) !== headerKey(r.owner))) throw new PipelineError("A matched record changed; create a new preview");
      for (const e164 of r.phones) await tx.phoneContactability.upsert({ where: { pipelineId_e164: { pipelineId: p.id, e164 } }, create: { pipelineId: p.id, e164 }, update: {} });
      await event(tx, p, actor, "propstream_candidates_imported", { batchId: id, row: r.row, fileHash: batch.fileHash, reportedOwner: r.owner, candidatePhones: r.phones, contactPermissionGranted: false }); imported++;
    }
    const result = { imported, skipped: rows.length - imported, permissionGranted: false, selectedRows: [...selectedRows].sort((a, b) => a - b) };
    await tx.pipelineImportBatch.update({ where: { id }, data: { status: "committed", result } });
    return result;
  });
}
