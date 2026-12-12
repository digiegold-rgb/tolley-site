import { readBody, account, response } from "@/lib/tagent/access";
import { listEntries, saveEntry } from "@/lib/tagent/entries";
export async function GET(r: Request) { return response(async () => { const a = await account(r); return listEntries(a.userId, new URL(r.url).searchParams.get("parentId")); }); }
export async function POST(r: Request) { return response(async () => { const a = await account(r); return saveEntry(a.userId, await readBody(r)); }); }
