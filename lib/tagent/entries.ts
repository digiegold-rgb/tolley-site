import { prisma } from "@/lib/prisma";
import { AccessError } from "./access";
import { z } from "zod";
export const entryInput = z.object({ name: z.string().trim().min(1).max(200), kind: z.enum(["folder", "file", "note"]), parentId: z.string().nullable().optional(), text: z.string().max(100000).optional(), base64: z.string().max(1400000).optional() }).strict();
export async function listEntries(userId: string, parentId: string | null = null) {
    return prisma.tagentEntry.findMany({ where: { userId, parentId }, select: { id: true, name: true, kind: true, parentId: true, updatedAt: true }, orderBy: { name: "asc" }, take: 500 });
}
export async function saveEntry(userId: string, input: unknown) {
    const parsed = entryInput.safeParse(input);
    if (!parsed.success)
        throw new AccessError(400, "Invalid file or folder");
    const v = parsed.data;
    const content = v.kind === "folder" ? undefined : v.base64 ? Buffer.from(v.base64, "base64") : Buffer.from(v.text ?? "");
    if (content && content.length > 1024 * 1024)
        throw new AccessError(413, "Maximum file size is 1 MB");
    return prisma.$transaction(async (tx) => {
        if (v.parentId && !await tx.tagentEntry.findFirst({ where: { id: v.parentId, userId, kind: "folder" } }))
            throw new AccessError(404, "Folder not found");
        const usage = await tx.$queryRaw<{
            bytes: bigint;
            count: bigint;
        }[]> `SELECT COALESCE(SUM(octet_length(content)),0)::bigint AS bytes, COUNT(*)::bigint AS count FROM "TagentEntry" WHERE "userId"=${userId}`;
        if (Number(usage[0].bytes) + (content?.length ?? 0) > 100 * 1024 * 1024 || Number(usage[0].count) >= 2000)
            throw new AccessError(409, "Workspace storage limit reached");
        return tx.tagentEntry.create({ data: { userId, name: v.name, kind: v.kind, parentId: v.parentId, content, mimeType: "application/octet-stream" }, select: { id: true, name: true, kind: true } });
    }, { isolationLevel: "Serializable" });
}
export async function readEntry(userId: string, id: string) {
    const entry = await prisma.tagentEntry.findFirst({ where: { userId, id } });
    if (!entry)
        throw new AccessError(404, "File not found");
    return entry;
}
export async function deleteEntry(userId: string, id: string) {
    await readEntry(userId, id);
    // Serializable transaction prevents concurrent inserts creating dangling children.
    return prisma.$transaction(async (tx) => {
        if (await tx.tagentEntry.count({ where: { userId, parentId: id } }))
            throw new AccessError(409, "Empty the folder first");
        await tx.tagentEntry.deleteMany({ where: { userId, id } });
        return { ok: true };
    }, { isolationLevel: "Serializable" });
}
