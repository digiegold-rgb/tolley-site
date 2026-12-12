import Link from "next/link";
import {requireOwnerTool} from "@/lib/leads/owner-tool-auth";
import {readDirectory} from "@/lib/leads/agent-directory";
import DirectorySearch from "@/components/leads/admin/DirectorySearch";
export const dynamic="force-dynamic";
export const metadata={title:"Agent Directory | T-Agent",robots:{index:false,follow:false}};
export default async function Page({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
 await requireOwnerTool('/leads/admin/agents');
 const raw=await searchParams;const filters=Object.fromEntries(Object.entries(raw).filter((e):e is [string,string]=>typeof e[1]==='string'));
 const data=await readDirectory(filters);
 const initial={...data,sync:data.sync?{...data.sync,checkedAt:data.sync.checkedAt?.toISOString()||null,publishedAt:data.sync.publishedAt?.toISOString()||null}:null};
 return <div className="space-y-6"><Link href="/hq/tagent-reviews" className="underline">Account verification and review queue →</Link><DirectorySearch initial={initial} filters={filters}/></div>;
}
