import { randomBytes, createHash } from "node:crypto";
import { account, response, AccessError } from "@/lib/tagent/access";
import { prisma } from "@/lib/prisma";
export async function GET(r: Request) { return response(async () => { const a = await account(r); return prisma.tagentKey.findMany({ where: { userId: a.userId, revokedAt: null }, select: { id: true, name: true, write: true, createdAt: true } }); }); }
export async function POST(r: Request) { return response(async () => { const a = await account(r); const b = await r.json(); if (typeof b.name !== "string" || !b.name.trim())
    throw new AccessError(400, "Name required"); if (await prisma.tagentKey.count({ where: { userId: a.userId, revokedAt: null } }) >= 20)
    throw new AccessError(409, "Revoke an existing key first"); const token = `ta_${randomBytes(32).toString("hex")}`; const key = await prisma.tagentKey.create({ data: { userId: a.userId, name: b.name.trim().slice(0, 100), write: b.write === true, hash: createHash("sha256").update(token).digest("hex") }, select: { id: true, name: true } }); return { ...key, token }; }); }
export async function DELETE(r: Request) { return response(async () => { const a = await account(r); const b = await r.json(); if (typeof b.id !== "string")
    throw new AccessError(400, "Key id required"); await prisma.tagentKey.updateMany({ where: { id: b.id, userId: a.userId }, data: { revokedAt: new Date() } }); return { ok: true }; }); }
