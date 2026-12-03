import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { getPublicProperty } from "@/lib/property-store";
import { propertyRateLimit } from "@/lib/property-access";
import { ComparePropertyLink, PropertyFooter, money, dateTime } from "@/components/housing/property-ui";
import { AskJaredForm } from "@/components/housing/ask-jared-form";
export const dynamic="force-dynamic";
export const metadata:Metadata={title:"Property facts | Your KC Homes",robots:{index:false,follow:false,noarchive:true}};
export default async function PropertyPage({params}:{params:Promise<{mlsId:string}>}){
  const {mlsId}=await params;if(!/^HMS[A-Za-z0-9_-]{1,50}$/.test(mlsId))notFound();
  let result: Awaited<ReturnType<typeof getPublicProperty>>|null=null;
  try{await propertyRateLimit(new Headers(await headers()));result=await getPublicProperty({mlsId});}catch{}
  if(result && result.outcome!=="matched")notFound();
  const p=result?.properties[0];
  return <main className="housing-container"><div className="py-8"><Link href="/housing/search" className="housing-link mb-6 inline-block text-base underline">Back to property search</Link>
  {!p ? <section className="py-12"><h1 className="text-3xl font-semibold">Listing information is unavailable.</h1><p className="mt-4 text-lg">We cannot confirm current displayable facts for this property. <Link className="underline" href="/housing#ask">Ask Jared to check it.</Link></p></section> : <>
    <section className="housing-hero mb-6"><p className="text-sm font-semibold">{p.status} · MLS {p.mlsId}</p><h1 className="mt-3">{p.address}</h1><p className="mt-3 text-xl">{p.city}, {p.state} {p.zip}</p><p className="mt-5 text-3xl font-bold">{money(p.price)}</p><p className="mt-3 text-sm leading-7">{p.attribution}</p><div className="mt-5"><ComparePropertyLink mlsId={p.mlsId}/></div></section>
    <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">{[["Bedrooms",p.beds],["Bathrooms",p.baths],["Square feet",p.sqft],["Property type",p.propertySubType || p.propertyType]].map(([k,v])=><div key={String(k)} className="housing-panel"><dt className="text-sm text-slate-600">{k}</dt><dd className="mt-2 text-xl font-semibold">{v??"Not supplied"}</dd></div>)}</dl>
    <section className="housing-panel mt-6"><h2 className="text-xl font-semibold">Know where the facts came from.</h2><dl className="mt-4 grid gap-4 text-base sm:grid-cols-2"><div><dt className="text-slate-600">Source</dt><dd>{p.source}</dd></div><div><dt className="text-slate-600">Feed last checked</dt><dd>{dateTime(p.checkedAt)}</dd></div><div><dt className="text-slate-600">Listing last modified at source</dt><dd>{dateTime(p.sourceModifiedAt)}</dd></div><div><dt className="text-slate-600">Not supplied by this feed</dt><dd>Original price, MLS days on market and price history.</dd></div></dl><p className="mt-5 text-sm leading-6 text-slate-600">A feed check confirms when our data was synchronized. It does not mean every listing changed then. Confirm status and details before making a decision.</p></section>
    <section className="housing-panel mt-6"><h2 className="text-2xl font-semibold">Ask Jared about this home</h2><p className="mb-6 mt-3 text-slate-600">Your property details are filled in. Add your question and contact information when you are ready to reach out.</p><AskJaredForm property={{address:`${p.address}, ${p.city}, ${p.state}`,zip:p.zip,mlsId:p.mlsId}}/></section>
  </>}<PropertyFooter checkedAt={p?.checkedAt}/></div></main>;
}
