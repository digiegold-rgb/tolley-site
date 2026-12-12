import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import { account, AccessError, readBody } from "@/lib/tagent/access";
import { listEntries, saveEntry, readEntry } from "@/lib/tagent/entries";
export const runtime = "nodejs";
export async function POST(r: Request) {
    try {
        if (!r.headers.has("authorization"))
            throw new AccessError(401, "Connect using your account API key");
        const origin = r.headers.get("origin");
        if (origin && origin !== new URL(r.url).origin)
            throw new AccessError(403, "Origin not allowed");
        const a = await account(r, true);
        const server = new McpServer({ name: "T-Agent private workspace", version: "1.0.0" });
        const result = (value: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(value) }] });
        server.tool("list_files", "List your private files and folders", { parentId: z.string().optional() }, async (v) => result(await listEntries(a.userId, v.parentId ?? null)));
        server.tool("read_file", "Read your private file as base64", { id: z.string() }, async (v) => { const e = await readEntry(a.userId, v.id); return result({ id: e.id, name: e.name, base64: e.content ? Buffer.from(e.content).toString("base64") : null }); });
        if (a.write)
            server.tool("save_note", "Save a private note or folder", { name: z.string().max(200), text: z.string().max(100000).optional(), kind: z.enum(["note", "folder"]), parentId: z.string().optional() }, async (v) => result(await saveEntry(a.userId, v)));
        const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
        await server.connect(transport);
        try {
            const out = await transport.handleRequest(r, { parsedBody: await readBody(r, 200000) });
            out.headers.set("Cache-Control", "private, no-store");
            return out;
        }
        finally {
            await server.close();
        }
    }
    catch (e) {
        return Response.json({ error: e instanceof AccessError ? e.message : "Connector unavailable" }, { status: e instanceof AccessError ? e.status : 503 });
    }
}
