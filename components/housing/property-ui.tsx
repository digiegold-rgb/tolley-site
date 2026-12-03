import Link from "next/link";
import "./property.css";
import { HM_AGENT_NAME, HM_BROKERAGE, HM_COMPANY, HM_CONTACT_PHONE } from "@/lib/homes";
import { PROPERTY_NOTICE, PROPERTY_SOURCE, propertyDisplayNotice, type propertyView } from "@/lib/property-public";
export type PropertyView = ReturnType<typeof propertyView>;
export const money=(n:number)=>new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",maximumFractionDigits:0}).format(n);
export const dateTime=(s:string)=>new Date(s).toLocaleString("en-US",{timeZone:"America/Chicago",dateStyle:"medium",timeStyle:"short"})+" CT";
export function PropertyBrand(){return <header className="flex flex-wrap items-center justify-between gap-5 border-b border-slate-200 pb-7">
  <Link href="/housing" className="max-w-[17rem]">
    {/* eslint-disable-next-line @next/next/no-img-element */}<img src="/homes/united-real-estate-kansas-city.png" alt={HM_BROKERAGE} width={390} height={170} className="h-auto w-full" />
  </Link><div className="text-sm leading-6 text-slate-700"><p className="font-semibold text-slate-950">{HM_AGENT_NAME} · {HM_COMPANY}</p><p>{HM_BROKERAGE}</p><a href={`tel:+1${HM_CONTACT_PHONE.replace(/\D/g,"")}`} className="underline underline-offset-4">{HM_CONTACT_PHONE}</a></div>
<div className="flex w-full items-center gap-6 pt-2"><img src="/homes/heartland-mls.png" alt="Heartland MLS" width={110} height={50} className="h-auto w-28"/><img src="/homes/mls-grid.png" alt="MLS GRID" width={90} height={60} className="h-auto w-20"/></div></header>;}
export function PropertyFooter({checkedAt}:{checkedAt?:string}={}){return <footer className="mt-12 border-t border-slate-200 pt-6 text-sm leading-6 text-slate-600"><p className="font-semibold text-slate-800">{PROPERTY_SOURCE}</p><p className="mt-2">{PROPERTY_NOTICE}</p>{checkedAt && <p className="mt-3">{propertyDisplayNotice(checkedAt)}</p>}<p className="mt-3">The data relating to real estate displayed on this website comes in part from the Heartland Multiple Listing Service database compilation. This website does not display all properties in that compilation or all participating brokers’ listings.</p><p className="mt-3">© {new Date().getFullYear()} Heartland Multiple Listing Service, Inc. All Rights Reserved. Equal Housing Opportunity.</p><div className="mt-4 flex flex-wrap gap-5"><Link href="/housing/agents" className="underline">Connect your assistant</Link><Link href="/housing/property-terms" className="underline">Property data terms</Link><Link href="/housing/property-terms#copyright" className="underline">Copyright / DMCA · Marta Grace</Link><Link href="/privacy" className="underline">Privacy</Link><Link href="/housing#ask" className="underline">Ask Jared</Link></div></footer>;}
export function PropertyCard({property:p}:{property:PropertyView}){return <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
  <div className="flex items-start justify-between gap-3"><p className="text-2xl font-bold tracking-tight text-slate-950">{money(p.price)}</p><span className="rounded-full bg-blue-50 px-3 py-1 text-sm font-medium text-blue-900">{p.status}</span></div>
  <h2 className="mt-5 text-xl font-semibold text-slate-950"><Link href={`/housing/property/${p.mlsId}`} className="underline decoration-slate-300 underline-offset-4">{p.address}</Link></h2>
  <p className="mt-1 text-slate-600">{p.city}, {p.state} {p.zip}</p>
  <p className="mt-4 text-base text-slate-800">{p.beds ?? "—"} beds · {p.baths ?? "—"} baths · {p.sqft===null ? "Area unavailable" : `${p.sqft.toLocaleString()} sq ft`}</p>
  <div className="mt-5 border-t border-slate-100 pt-4 text-sm leading-6 text-slate-600"><p>{p.attribution}</p><p>{PROPERTY_SOURCE} · {p.mlsId}</p><p>Feed checked {dateTime(p.checkedAt)}</p></div>
</article>;}
