import {researchAudit} from "@/lib/leads/research-audit";
import ResearchSettings from "@/components/leads/ResearchSettings";
import AddressSearch from "@/components/leads/AddressSearch";
import {selectedCounties} from "@/lib/leads/territory";
import Link from "next/link";
import { requireOwnerTool } from "@/lib/leads/owner-tool-auth";
import { prisma } from "@/lib/prisma";
import { mlsObservationIsStale, privateMlsResearchSchema } from "@/lib/leads/mls-research";

export const dynamic = "force-dynamic";
export default async function MlsToolsPage() {
  const session = await requireOwnerTool("/leads/tools/mls");
  const sub = await prisma.leadSubscriber.findUnique({where:{userId:session.user!.id!}});
  const [receipt,rows] = sub ? await Promise.all([
    prisma.crmActivity.findUnique({where:{id:`mls-sweep:${sub.id}`}}),
    prisma.crmActivity.findMany({where:{subscriberId:sub.id,type:"mls_capture"},orderBy:{createdAt:"desc"},take:100}),
  ]) : [null,[]];
  const audit = await researchAudit();
  const settings = sub ? await prisma.crmActivity.findUnique({where:{id:`research-settings:${sub.id}`}}) : null;
  const report = receipt?.metadata as {runId?:string;status?:string;message?:string;observedAt?:string} | null;
  return <div className="mx-auto max-w-5xl space-y-6">
    <Link href="/leads/tools/spark" className="inline-block text-teal-200 underline">Watch Spark Live →</Link>
    <details className="rounded-xl border border-white/15 p-5"><summary className="font-semibold cursor-pointer">Source health and evidence audit</summary><p className="my-3">Sample: {audit.sample} dossiers (up to 20 completed and 10 partial/failed). Owner records: {audit.ownerRecords}; phone candidates: {audit.phones}; tax records: {audit.taxRecords}; deed records: {audit.deeds}. Presence does not establish accuracy.</p><p>{audit.groups.map(g=>`${g.status}: ${g._count}`).join(" · ")}</p><div className="overflow-auto"><table className="mt-4 w-full text-left text-sm"><thead><tr><th>Source module</th><th>Reported success</th><th>Dated evidence</th><th>Latest source date</th></tr></thead><tbody>{Object.entries(audit.sources).map(([name,v])=><tr key={name}><td className="py-2">{name}</td><td>{v.completed}/{v.runs}</td><td>{v.dated}/{v.runs}</td><td>{v.latest?.slice(0,10)||"Not established"}</td></tr>)}</tbody></table></div><p className="mt-3 text-sm">A successful module may have returned only links. This measures saved results, not current provider availability or account entitlements.</p></details>
    <p className="text-sm text-white/65">Automated phone-provider configuration: {process.env.SKIP_TRACE_API_KEY || process.env.PROPSTREAM_API_KEY ? "configured; verify actual returned matches in the audit" : "not configured; use attributable manual imports and review candidates"}. RPR records require an actual imported result; availability is not proof of a current payoff.</p>
    <AddressSearch />
    <ResearchSettings initial={selectedCounties(settings?.metadata)} />
    <header><p className="text-sm text-teal-200">Owner research</p><h1 className="mt-2 text-3xl font-semibold">Live MLS research</h1><p className="mt-3 text-white/65">Spark searches your signed-in Remine account each weekday before the 8am desk drop. Verified property captures remain private to this workspace. No messages are sent.</p></header>
    <section className="rounded-xl border border-white/15 p-5"><h2 className="font-semibold">{report?.status?.replaceAll("_"," ") || "Awaiting first sweep"}</h2><p className="mt-2 text-white/65">{report?.message || "The browser worker has not reported a sweep yet."}</p>{report?.observedAt && <p className="mt-2 text-sm text-white/50">Last observed: {new Date(report.observedAt).toLocaleString("en-US",{timeZone:"America/Chicago"})} CT{mlsObservationIsStale(report.observedAt) ? " · Stale; a fresh sweep is needed." : ""}</p>}</section>
    <p className="text-sm text-white/60">An expired login or verification challenge pauses collection. Sign into Heartland in the research browser on Spark, then the next scheduled attempt can resume.</p>
    <div className="grid gap-4 sm:grid-cols-2">{rows.flatMap(row=>{const p=privateMlsResearchSchema.safeParse(row.metadata);return p.success ? [<Link key={row.id} href={`/leads/mls/${encodeURIComponent(row.id)}`} className="rounded-xl border border-white/10 p-5"><h2 className="font-semibold">{p.data.capture.address}</h2><p className="mt-2 text-sm text-white/60">{p.data.capture.city} · {p.data.capture.status} · {p.data.score}/100</p><p className="mt-2 text-xs text-white/50">Observed {new Date(p.data.capture.observedAt).toLocaleString("en-US",{timeZone:"America/Chicago"})} CT{report?.status !== "ready" || report.runId !== p.data.runId || mlsObservationIsStale(p.data.capture.observedAt) ? " · Previous observation; requires a fresh sweep" : ""}</p></Link>] : [];})}</div>
    <Link href="/leads" className="block text-teal-200 underline">Open Today drafts</Link>
  </div>;
}
