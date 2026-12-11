import { prisma } from "@/lib/prisma";
import { qualificationReport, housingInquiry } from "@/lib/housing-intelligence/outcomes";
import SparkHealth from "./spark-health";
import Access from "./access";
import Review from "./review";
import Link from "next/link";
import { HousingFrame } from "@/components/housing/housing-frame";
import {requireOwnerTool} from "@/lib/leads/owner-tool-auth";
import { dossier, feedHealth, searchParcels } from "@/lib/housing-intelligence/evidence";

export const dynamic = "force-dynamic";
export const metadata = { title: "Housing intelligence | Tolley HQ", robots: { index: false, follow: false } };
const money = (value: number | null) => value === null ? "Unknown" : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(value);

export default async function Page({ native=false, searchParams }: { native?:boolean; searchParams: Promise<{ address?: string; parcel?: string }> }) {
  await requireOwnerTool(native?"/leads/tools/property-intelligence/systems":"/hq/housing-intelligence");
  const params = await searchParams;
  const address = typeof params.address === "string" ? params.address.trim().slice(0, 240) : "";
  const id = typeof params.parcel === "string" ? params.parcel.slice(0, 120) : "";
  const [health, matches, selected] = await Promise.all([feedHealth(), address ? searchParcels(address) : [], id ? dossier(id) : null]);
  const [report, inquiries] = await Promise.all([qualificationReport(prisma), prisma.leadAction.findMany({
    where: housingInquiry, orderBy: { createdAt: "desc" }, take: 50,
    select: { id: true, name: true, createdAt: true, housingQualification: { select: { qualified: true } } },
  })]);
  const spark = await prisma.housingSparkHealth.findUnique({ where: { id: "gx10" } });
  const now = new Date();
  const ledger = await prisma.housingServiceSpend.aggregate({ where: { month: now.toISOString().slice(0,7) }, _sum: { maxCents: true } });
  return <HousingFrame workspace={native?'/leads/tools/property-intelligence/systems':'/hq/housing-intelligence'}><main className="housing-container space-y-5 py-8 text-base">
    <h1 className="text-3xl font-semibold">Housing intelligence</h1>
    <section className="housing-panel space-y-2"><h2 className="text-xl font-semibold">Heartland public feed</h2>
      {health ? <p>{health.current ? "Current" : "Unavailable or stale"} · {health.recordCount.toLocaleString()} records in the published snapshot · Spark checked {health.checkedAt.toISOString()}.</p> : <p>No publisher checkpoint received.</p>}</section>
    <section className="housing-panel space-y-2"><h2 className="text-xl font-semibold">Spark data health</h2>
      {spark ? <><p>{now.getTime() - spark.observedAt.getTime()>30*60000 ? "Stale report" : "Report received"} · {spark.observedAt.toISOString()}</p><SparkHealth snapshot={spark.snapshot}/></> : <p>Awaiting the first Spark health report.</p>}
      <p>New service spend reserved this UTC month: {money((ledger._sum.maxCents ?? 0)/100)} of $100.</p></section>
    <div className="housing-panel"><Access endpoint={native?'/api/leads/housing-access':undefined}/></div>
    <section className="housing-panel space-y-2"><h2 className="text-xl font-semibold">Property dossier</h2>
      <form className="flex flex-wrap gap-2 py-3"><label>Exact street address <input className="rounded border p-2" name="address" defaultValue={address} required maxLength={240}/></label><button className="rounded border px-3">Find parcels</button></form>
      {address && !matches.length && <p>No matching parcel in the saved records.</p>}
      <ul>{matches.map(row => <li key={row.id}><Link className="underline" href={`?parcel=${encodeURIComponent(row.id)}`}>{[row.address,row.city,row.state,row.parcelnumb].filter(Boolean).join(" · ")}</Link></li>)}</ul>
      {matches.length === 50 && <p>Showing the first 50 matches.</p>}
      {id && !selected && <p>Parcel unavailable.</p>}
      {selected && <article className="space-y-3"><h3 className="text-lg">{[selected.parcel.address,selected.parcel.city,selected.parcel.state].filter(Boolean).join(", ")}</h3>
        <p>Regrid record {selected.parcel.regridId} · retrieved {selected.parcel.regridFetchedAt.toISOString()}</p>
        <dl><dt>Parcel number</dt><dd>{selected.parcel.parcelnumb || "Unknown"}</dd><dt>Owner on file</dt><dd>{selected.parcel.owner || "Unknown"}</dd>
        <dt>Tax amount on file</dt><dd>{money(selected.parcel.taxamt)}</dd><dt>Parcel value on file</dt><dd>{money(selected.parcel.parval)}</dd></dl>
        <h4>Recorded mortgage evidence</h4>{selected.mortgages.length ? <ul>{selected.mortgages.map((m,i) => <li key={m.importId+i}>{m.date || "Date unknown"} · {m.lender || "Lender unknown"} · recorded amount {money(m.amount)} · RPR import {m.importId}, imported {m.importedAt.toISOString()}</li>)}</ul> : <p>No mortgage evidence from a merged RPR import linked to this listing.</p>}
        {selected.linkedJobs.length > 0 && <><h4>Linked research dossiers</h4><ul>{selected.linkedJobs.map(job=><li key={job.id}><Link className="underline" href={`/leads/dossier/${encodeURIComponent(job.id)}`}>Research from {job.createdAt.toISOString().slice(0,10)}</Link></li>)}</ul></>}
        {selected.notices.length > 0 && <><h4>Notices linked through the parcel’s lead</h4><ul>{selected.notices.map(n=><li key={n.id}>{n.source} · received {n.createdAt.toISOString().slice(0,10)} · {n.status} · reported sale date {n.saleDate?.toISOString().slice(0,10) || "unknown"} {/^https?:\/\//i.test(n.sourceUrl) && <a className="underline" href={n.sourceUrl} rel="noreferrer">Source notice</a>}</li>)}</ul></>}
        <p>Current mortgage balance, payoff, insurance premium and coverage are unknown.</p></article>}
    </section>
    <section className="housing-panel space-y-2"><h2 className="text-xl font-semibold">Housing inquiry outcomes</h2>
      <p>Record whether follow-up confirmed a genuine housing inquiry within the practice’s service area. Leave inquiries awaiting follow-up unreviewed.</p>
      <p>{report.reviewed} reviewed · {report.training} available before the chronological split · {report.holdout} held out · {report.status.replaceAll("_"," ")}.</p>
      {report.status === "holdout_passed" && <p>Timeline ranking among reviewed inquiries: {report.rankedTimelines.map(([key,value]) => key+" ("+Math.round(value*100)+"%)").join(", ")}.</p>}
      <ul>{inquiries.map(r => <li key={r.id} className="py-2">{r.name || "Housing inquiry"} · {r.createdAt.toISOString().slice(0,10)} · {r.housingQualification ? (r.housingQualification.qualified ? "qualified" : "unqualified") : "awaiting review"} · <Review endpoint={native?'/api/leads/housing-qualification':undefined} id={r.id}/></li>)}</ul>
    </section></main></HousingFrame>;
}
