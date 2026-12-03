import { z } from "zod";
import type { Prisma, PipelineRegistrySnapshot } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { hash, normalizePhone, PipelineError, type Scrub } from "./policy";
import { transaction } from "./store";

export const snapshotSchema = z.object({
  registry: z.enum(["federal", "missouri"]), mode: z.enum(["full", "delta"]),
  areas: z.array(z.string().regex(/^[2-9]\d{2}$/)).min(1).max(20),
  asOf: z.iso.datetime({ offset: true }), baseId: z.string().max(100).nullable(),
  sourceRef: z.string().trim().min(3).max(1000), fileHash: z.string().regex(/^[a-f0-9]{64}$/),
  expectedRows: z.number().int().min(1).max(5000000), expectedParts: z.number().int().min(1).max(5000),
}).strict();
export const partSchema = z.object({ id: z.string(), part: z.number().int().nonnegative(), rows: z.array(z.object({ phone: z.string().max(30), listed: z.boolean() }).strict()).min(1).max(1000) }).strict();
type DB = Prisma.TransactionClient;
const phoneHash = (s: string) => hash(`foreclosure-dnc:${normalizePhone(s)}`);

async function latest(db: DB, registry: string, area: string) {
  return db.pipelineRegistrySnapshot.findFirst({ where: { registry, status: "active", areas: { has: area } }, orderBy: [{ asOf: "desc" }, { activatedAt: "desc" }, { id: "desc" }] });
}
async function chain(db: DB, start: PipelineRegistrySnapshot) {
  const out = [start], seen = new Set([start.id]);
  while (out.at(-1)!.mode === "delta") {
    const tail = out.at(-1)!;
    const base = tail.baseId && await db.pipelineRegistrySnapshot.findUnique({ where: { id: tail.baseId } });
    if (!base || base.status !== "active" || base.registry !== start.registry || JSON.stringify(base.areas) !== JSON.stringify(start.areas) || base.asOf >= tail.asOf || seen.has(base.id) || out.length >= 32) throw new PipelineError("Registry change chain is incomplete; upload a full list");
    out.push(base); seen.add(base.id);
  }
  if (out.at(-1)!.mode !== "full") throw new PipelineError("Registry has no full-list baseline");
  return out;
}
export async function startRegistry(input: unknown, actor: string) {
  const c = snapshotSchema.parse(input), asOf = new Date(c.asOf);
  if (asOf > new Date() || c.expectedParts !== Math.ceil(c.expectedRows / 1000)) throw new PipelineError("Invalid date or upload part count", 400);
  const areas = [...new Set(c.areas)].sort(); if (areas.length !== c.areas.length) throw new PipelineError("Duplicate area codes", 400);
  if (c.mode === "full" && c.baseId) throw new PipelineError("Full lists cannot specify a baseline", 400);
  if (c.mode === "delta") {
    const base = c.baseId && await prisma.pipelineRegistrySnapshot.findUnique({ where: { id: c.baseId } });
    if (!base || base.status !== "active" || base.registry !== c.registry || JSON.stringify(base.areas) !== JSON.stringify(areas) || base.asOf >= asOf) throw new PipelineError("Select the active full/change-list baseline covering exactly these area codes");
    for (const area of areas) if ((await latest(prisma, c.registry, area))?.id !== base.id) throw new PipelineError("Baseline has been superseded");
    await chain(prisma, base);
  }
  return prisma.pipelineRegistrySnapshot.create({ data: { ...c, areas, asOf, actor } });
}
export async function uploadRegistryPart(input: unknown, actor: string) {
  const c = partSchema.parse(input);
  return transaction(async tx => {
    const s = await tx.pipelineRegistrySnapshot.findUnique({ where: { id: c.id } });
    if (!s || s.actor !== actor) throw new PipelineError("Registry upload not found", 404);
    if (s.status !== "uploading" || c.part >= s.expectedParts) throw new PipelineError("Upload is closed or part is out of range");
    const expected = Math.min(1000, s.expectedRows - c.part * 1000);
    if (c.rows.length !== expected) throw new PipelineError("Incomplete upload part", 400);
    const digest = hash(c.rows), old = await tx.pipelineRegistryPart.findUnique({ where: { snapshotId_part: { snapshotId: s.id, part: c.part } } });
    if (old) { if (old.hash !== digest) throw new PipelineError("Part was already uploaded with different content"); return { ok: true, replay: true }; }
    // Require ordered chunks; last change wins within a change file.
    if (await tx.pipelineRegistryPart.count({ where: { snapshotId: s.id } }) !== c.part) throw new PipelineError("Upload the next sequential part");
    const unique = new Map<string, boolean>();
    for (const r of c.rows) {
      const phone = normalizePhone(r.phone);
      if (!s.areas.includes(phone.slice(2, 5)) || (s.mode === "full" && !r.listed)) throw new PipelineError("Row is outside declared coverage or is a deletion in a full list", 400);
      unique.set(phoneHash(phone), r.listed);
    }
    if (s.mode === "full") await tx.pipelineRegistryEntry.createMany({ data: [...unique].map(([phoneHash, listed]) => ({ snapshotId: s.id, phoneHash, listed })), skipDuplicates: true });
    else {
      await tx.pipelineRegistryEntry.deleteMany({ where: { snapshotId: s.id, phoneHash: { in: [...unique.keys()] } } });
      await tx.pipelineRegistryEntry.createMany({ data: [...unique].map(([phoneHash, listed]) => ({ snapshotId: s.id, phoneHash, listed })) });
    }
    await tx.pipelineRegistryPart.create({ data: { snapshotId: s.id, part: c.part, hash: digest, rows: c.rows.length } });
    return { ok: true, part: c.part };
  });
}
export async function activateRegistry(id: string, actor: string, completeFile: boolean) {
  if (completeFile !== true) throw new PipelineError("Confirm this is the complete downloaded file, not a sample or search result", 400);
  return transaction(async tx => {
    const s = await tx.pipelineRegistrySnapshot.findUnique({ where: { id }, include: { parts: true } });
    if (!s || s.actor !== actor) throw new PipelineError("Upload not found", 404);
    if (s.status === "active") return { ok: true, replay: true };
    if (s.status !== "uploading" || s.parts.length !== s.expectedParts || s.parts.reduce((n, p) => n + p.rows, 0) !== s.expectedRows) throw new PipelineError("All file parts must finish before activation");
    for (const area of s.areas) {
      const current = await latest(tx, s.registry, area);
      if (current && current.asOf >= s.asOf) throw new PipelineError("A current or newer registry file is already active");
      if (s.mode === "delta" && current?.id !== s.baseId) throw new PipelineError("Change file baseline changed; import again against the current baseline");
    }
    await tx.pipelineRegistrySnapshot.update({ where: { id }, data: { status: "active", activatedAt: new Date() } });
    // New registry evidence invalidates approvals conservatively. No contact permission is granted.
    await tx.pipelineTouch.updateMany({ where: { channel: { in: ["sms", "call"] }, status: "approved", OR: s.areas.map(a => ({ recipient: { startsWith: `+1${a}` } })) }, data: { status: "draft", approvedBy: null, approvedAt: null, contentHash: null } });
    return { ok: true, rows: s.expectedRows, permissionGranted: false };
  });
}
export async function registryFlags(db: DB, phone: string, now = new Date()) {
  const out: Record<string, { listed: boolean; asOf: Date; id: string; fresh: boolean }> = {};
  for (const registry of ["federal", "missouri"]) {
    const s = await latest(db, registry, normalizePhone(phone).slice(2, 5)); if (!s) continue;
    const snapshots = await chain(db, s);
    const entries = await db.pipelineRegistryEntry.findMany({ where: { snapshotId: { in: snapshots.map(x => x.id) }, phoneHash: phoneHash(phone) } });
    const newest = snapshots.map(x => entries.find(e => e.snapshotId === x.id)).find(Boolean);
    out[registry] = { listed: newest?.listed ?? false, asOf: s.asOf, id: s.id, fresh: s.asOf <= now && now.getTime() - s.asOf.getTime() <= 31 * 86400000 };
  }
  return out;
}
// Imported lists supplement, never manufacture, the separately documented consent/litigator checks.
export async function effectiveScrub(db: DB, phone: string, scrub: Scrub | null, mailingAddress: string | null, now = new Date()): Promise<Scrub | null> {
  if (!scrub) return null;
  const flags = await registryFlags(db, phone, now);
  const s = { ...scrub };
  if (flags.federal) s.federalDnc = flags.federal.listed ? true : flags.federal.fresh ? false : null;
  if (flags.missouri) {
    // Any match blocks. A nonmatch clears Missouri only for a documented MO mailing address.
    if (flags.missouri.listed) s.stateDnc = true;
    else if (/\bMO\s+\d{5}(?:-\d{4})?\s*$/i.test(mailingAddress || "")) s.stateDnc = flags.missouri.fresh ? false : null;
  }
  return s;
}
