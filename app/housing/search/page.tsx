import type { Metadata } from "next";
import { headers } from "next/headers";
import { mapListings } from "@/components/housing/area-map";
import { StreetMap } from "@/components/housing/street-map";
import { PropertyCard, PropertyFooter, dateTime } from "@/components/housing/property-ui";
import { PropertySearchSchema } from "@/lib/property-public";
import { searchPublicProperties, publicPropertiesEnabled, PropertyError } from "@/lib/property-store";
import { propertyRateLimit } from "@/lib/property-access";
export const dynamic="force-dynamic";
export const metadata: Metadata={title:"Find a Kansas City home | Your KC Homes",description:"Search permitted Heartland residential listings with source dates and listing brokerage attribution.",alternates:{canonical:"https://www.tolley.io/housing/search"},robots:{index:false,follow:false,noarchive:true}};
const inputClass="mt-2 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-950 focus:outline-2 focus:outline-blue-700";
export default async function Search({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
  const raw=await searchParams;
  const q=Object.fromEntries(Object.entries(raw).filter(([,v])=>typeof v==="string" && v!==""));
  let result: Awaited<ReturnType<typeof searchPublicProperties>>|null=null, message="";
  const enabled=publicPropertiesEnabled();
  if(Object.keys(q).length){
    const parsed=PropertySearchSchema.safeParse(q);
    if(!parsed.success)message="Enter a city, ZIP or street address and check your price and bedroom filters.";
    else try{await propertyRateLimit(new Headers(await headers()));result=await searchPublicProperties(parsed.data);}
    catch(err){message=err instanceof PropertyError && err.status===429 ? "You’ve reached the search limit. Please try again later." : "Current listing information is temporarily unavailable. Please contact Jared to check a property.";}
  }
  const pins = mapListings(result?.properties ?? []);
  return <main className="housing-container"><div className="py-8">
    <section className="housing-hero mb-6"><h1>Find a home in Kansas City</h1><p className="mt-4 max-w-2xl text-lg leading-8">Search Missouri and Kansas residential listings by city, ZIP, street address or MLS number. Results include the listing brokerage and latest feed check.</p></section>
    {!enabled && <p role="status" className="housing-notice mb-6">Property search is being prepared. <a href="/housing#ask" className="font-semibold underline">Ask Jared about a home</a> while listing access is being connected.</p>}
    <form action="/housing/search" className="housing-panel grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <label className="text-sm font-medium sm:col-span-2">City, ZIP, address or MLS number<input name="query" defaultValue={typeof q.query==="string"?q.query:""} placeholder="Independence or 64055" maxLength={120} required className={inputClass}/></label>
      <label className="text-sm font-medium">Maximum price<input name="maxPrice" type="number" min={1} max={100000000} defaultValue={typeof q.maxPrice==="string"?q.maxPrice:""} placeholder="Any price" className={inputClass}/></label>
      <label className="text-sm font-medium">Minimum bedrooms<input name="minBeds" type="number" min={0} max={20} defaultValue={typeof q.minBeds==="string"?q.minBeds:""} placeholder="Any" className={inputClass}/></label>
      <label className="text-sm font-medium">State<select name="state" defaultValue={typeof q.state==="string"?q.state:""} className={inputClass}><option value="">Missouri and Kansas</option><option value="MO">Missouri</option><option value="KS">Kansas</option></select></label>
      <div className="flex flex-wrap items-center gap-4 sm:col-span-2 lg:col-span-4"><button disabled={!enabled} className="housing-primary">Search homes</button></div>
    </form>
    {message && <p role="alert" className="housing-warning mt-6">{message}</p>}
    {result && <section className="mt-9" aria-label="Search results"><div className="mb-5 flex flex-wrap items-end justify-between gap-3"><h2 className="text-2xl font-semibold">{result.properties.length ? `${result.properties.length}${result.moreMatches?"+":""} matching homes` : "No matching listings"}</h2><p className="text-sm text-slate-600">Feed checked {dateTime(result.checkedAt)}</p></div>{!result.properties.length && <p className="text-slate-700">Try a broader search. An absent result does not mean a property is off market.</p>}{pins.length > 0 && <div className="mb-6"><StreetMap label="Search results" center={pins[0].point} listings={pins} listingNote={`${pins.length} of ${result.properties.length} shown listings have published map points.`}/></div>}<div className="grid gap-5 md:grid-cols-2">{result.properties.map(p=><PropertyCard key={p.mlsId} property={p}/>)}</div>{result.moreMatches && <p className="mt-6 text-slate-700">More homes match. Narrow your location, price or bedrooms to refine these results.</p>}</section>}
    <PropertyFooter checkedAt={result?.checkedAt}/>
  </div></main>;
}
