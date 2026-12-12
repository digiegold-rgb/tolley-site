import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { isAdminEmail } from "@/lib/admin-auth";
import { createHash } from "node:crypto";
import { consumeRateLimit } from "@/lib/rate-limit";
export class AccessError extends Error {
    constructor(public status: number, message: string) { super(message); }
}
export async function account(request?: Request, allowKey = false) {
    if (allowKey && request?.headers.has("authorization")) {
        const token = request.headers.get("authorization")?.match(/^Bearer (ta_[a-f0-9]{64})$/)?.[1];
        if (!token)
            throw new AccessError(401, "Invalid connector credential");
        const key = await prisma.tagentKey.findUnique({ where: { hash: createHash("sha256").update(token).digest("hex") } });
        if (!key || key.revokedAt)
            throw new AccessError(401, "Connector credential revoked or invalid");
        const limit = await consumeRateLimit(`tagent-key:${key.id}`, 120, 60);
        if (!limit.allowed)
            throw new AccessError(429, "Too many requests");
        return { userId: key.userId, owner: false, write: key.write };
    }
    const session = await auth();
    if (!session?.user?.id || session.mfaRequired)
        throw new AccessError(401, "Complete sign in");
    const writing = request && !["GET", "HEAD", "OPTIONS"].includes(request.method);
    if (writing && (session.impersonatedBy || request.headers.get("origin") !== new URL(request.url).origin))
        throw new AccessError(403, "Write not allowed");
    await prisma.tagentWorkspace.upsert({ where: { userId: session.user.id }, create: { userId: session.user.id }, update: {} });
    return { userId: session.user.id, owner: !session.impersonatedBy && isAdminEmail(session.user.email), write: !session.impersonatedBy };
}
export async function response(fn: () => Promise<unknown>) {
    try {
        return Response.json(await fn(), { headers: { "Cache-Control": "private, no-store" } });
    }
    catch (e) {
        if (e instanceof AccessError)
            return Response.json({ error: e.message }, { status: e.status });
        console.error("tagent request failed", e instanceof Error ? e.name : "unknown");
        return Response.json({ error: "Unable to complete request" }, { status: 503 });
    }
}
export async function readBody(request: Request, maxBytes = 1500000): Promise<unknown> {
    const reader = request.body?.getReader();
    if (!reader)
        throw new AccessError(400, "Request body required");
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
        const { done, value } = await reader.read();
        if (done)
            break;
        size += value.length;
        if (size > maxBytes) {
            await reader.cancel();
            throw new AccessError(413, "Request too large");
        }
        chunks.push(value);
    }
    try {
        return JSON.parse(Buffer.concat(chunks).toString("utf8"));
    }
    catch {
        throw new AccessError(400, "Invalid JSON");
    }
}
