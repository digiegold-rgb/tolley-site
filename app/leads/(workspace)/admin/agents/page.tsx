import Link from "next/link";
import { requireOwnerTool } from "@/lib/leads/owner-tool-auth";
import { readDirectory } from "@/lib/leads/agent-directory";
export const dynamic="force-dynamic";
export const metadata={title:"Agent Directory | T-Agent",robots:{index:false,follow:false}};
export default async function Page({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}) {
 await requireOwnerTool("/leads/admin/agents");
 const raw=await searchParams; const p=Object.fromEntries(Object.entries(raw).filter((e):e is [string,string]=>typeof e[1]==="string"));
 const data=await readDirectory(p);
 const href=(page:number)=>"?"+new URLSearchParams({...p,page:String(page)});
 const stale=!data.sync?.checkedAt||Date.now()-data.sync.checkedAt.getTime()>36*3600000;
 return <div className="space-y-6"><Link href="/leads/admin" className="text-sm text-white/60">← Admin</Link>
 <div><h1 className="text-2xl font-semibold">Agent Directory</h1><p className="mt-2 text-sm text-white/60">Heartland MLS agent contacts · Updated daily</p></div>
 <form className="flex flex-wrap gap-3"><input aria-label="Search agents" name="q" defaultValue={p.q} placeholder="Name, email, phone, license or brokerage" className="min-w-64 flex-1 rounded-xl border border-white/20 bg-black/30 p-3"/>
 <select aria-label="Member status" name="status" defaultValue={p.status||"active"} className="rounded-xl bg-zinc-900 p-3"><option value="active">Active agents</option><option value="inactive">Inactive agents</option><option value="all">All agents</option></select>
 <select aria-label="Brokerage" name="brokerage" defaultValue={p.brokerage||""} className="max-w-64 rounded-xl bg-zinc-900 p-3"><option value="">All brokerages</option>{data.offices.map(o=><option key={o}>{o}</option>)}</select>
 <button className="rounded-xl bg-blue-600 px-6 py-3">Search</button></form>
 <div className="text-sm text-white/60">{data.total.toLocaleString()} matching agents · Last successful refresh: {data.sync?.checkedAt?.toLocaleString("en-US",{timeZone:"America/Chicago"})||"Awaiting initial import"} Central
 {stale&&<p className="mt-2 text-amber-300">Updates are overdue. These are the last saved records.</p>}{data.sync?.error&&<p className="mt-2 text-amber-300">The latest refresh failed. The worker will retry automatically.</p>}</div>
 <div className="overflow-x-auto rounded-xl border border-white/15"><table className="w-full text-left text-sm"><thead className="bg-white/5"><tr>{["Agent","Email","Direct phone","Office phone","License number","Brokerage","Updated"].map(h=><th key={h} className="whitespace-nowrap p-3">{h}</th>)}</tr></thead><tbody>{data.members.map(m=><tr key={m.id} className="border-t border-white/10"><td className="p-3"><div>{m.name||"Name unavailable"}</div><div className="text-xs text-white/50">{m.mlsId} · {m.status}</div></td>{[m.email,m.phone,m.officePhone,m.license].map((v,i)=><td key={i} className="whitespace-nowrap p-3">{v||"Not provided"}</td>)}<td className="p-3">{m.brokerage||"Name unavailable"}<div className="text-xs text-white/50">{m.officeId}</div></td><td className="whitespace-nowrap p-3">{m.modified?new Date(m.modified).toLocaleDateString("en-US"):"Not provided"}</td></tr>)}</tbody></table>{!data.members.length&&<p className="p-6">No matching agents.</p>}</div>
 <div className="flex items-center gap-5">{data.page>1&&<Link href={href(data.page-1)}>← Previous</Link>}<span>Page {data.page} of {Math.max(1,Math.ceil(data.total/50))}</span>{data.page*50<data.total&&<Link href={href(data.page+1)}>Next →</Link>}</div>
 <p className="text-xs text-white/40">License numbers and contact details are supplied by Heartland MLS. Missing fields are not independently researched.</p></div>;
}
