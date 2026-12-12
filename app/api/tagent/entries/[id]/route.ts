import { account, response } from "@/lib/tagent/access";
import { readEntry, deleteEntry } from "@/lib/tagent/entries";
type Context = {
    params: Promise<{
        id: string;
    }>;
};
export async function GET(r: Request, c: Context) { return response(async () => { const a = await account(r); const e = await readEntry(a.userId, (await c.params).id); return { ...e, content: undefined, base64: e.content ? Buffer.from(e.content).toString("base64") : null }; }); }
export async function DELETE(r: Request, c: Context) { return response(async () => { const a = await account(r); return deleteEntry(a.userId, (await c.params).id); }); }
