import { SeasonalAccent } from "@/components/housing/seasonal-accent";
import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { HousingAreaPicker } from "@/components/housing/area-picker";
import { AreaMarket } from "@/components/housing/area-market";
import { resolveHousingArea } from "@/lib/housing-area-server";
import { HM_AGENT_NAME, HM_BROKERAGE, HM_COMPANY, HM_CONTACT_PHONE, HM_LISTING_FEE_OFFER, HM_SELLER_COSTS } from "@/lib/homes";
import { SellerPricingReview } from "./pricing-review";
import { SellerProceeds } from "./proceeds";

export const dynamic="force-dynamic";
export const metadata:Metadata={
  title:"Sell your Kansas City home | Your KC Homes",
  description:`${HM_LISTING_FEE_OFFER} Estimate your proceeds and request a pricing review from Jared Tolley.`,
  alternates:{canonical:"https://www.tolley.io/housing/sell"},
};

export default async function SellPage({searchParams}:{searchParams:Promise<{area?:string|string[]}>}) {
  const params=await searchParams;
  const selection=await resolveHousingArea(params.area);
  const areaLabel=selection.area.name+", "+selection.area.state;
  return <main className="housing-container space-y-6 py-6 sm:py-8">
    <HousingAreaPicker selection={selection} path="/housing/sell"/>
    <header className="housing-hero housing-seasonal-hero grid items-center gap-7 md:grid-cols-[minmax(0,1fr)_12rem]">
      <SeasonalAccent/>
      <div>
      <p className="mb-3 text-sm font-semibold">{areaLabel}</p>
      <h1>Your price. Your proceeds. Your next move.</h1>
      <p className="mt-5 max-w-2xl text-xl font-semibold">{HM_LISTING_FEE_OFFER}</p>
      <div className="mt-4 sm:mt-6 flex flex-wrap items-center gap-4"><a className="housing-primary" href="#pricing-review">Get my selling plan</a><a className="housing-hero-contact" href="#seller-net">Estimate my proceeds</a></div>
      <p className="mt-3 max-w-2xl text-lg">Explore your local market and what you might take home. For a price range specific to your property, ask Jared to review comparable sales, condition and timing.</p>
      </div>
      <div className="flex items-center gap-3 border-t border-white/25 pt-5 md:block md:border-t-0 md:border-l md:pl-6 md:pt-0">
        <Image src="/homes/headshot.jpg" alt={HM_AGENT_NAME} width={144} height={144} className="h-14 w-14 rounded-full object-cover md:h-28 md:w-28"/>
        <div className="md:mt-3"><strong className="text-lg">{HM_AGENT_NAME}</strong><p className="text-sm">{HM_COMPANY}<br/>{HM_BROKERAGE}</p>
          <a className="housing-hero-contact mt-2 text-sm" href={"tel:+1"+HM_CONTACT_PHONE.replace(/\D/g,"")}>{HM_CONTACT_PHONE}</a></div>
      </div>
    </header>
    <AreaMarket area={selection.area} audience="seller"/>
    <SellerProceeds/>
    <section className="housing-panel" aria-labelledby="seller-plan-title">
      <h2 className="text-2xl font-semibold" id="seller-plan-title">Build a plan for your sale</h2>
      <div className="mt-5 grid gap-6 md:grid-cols-3">
        <div><h3 className="font-semibold">Choose what to prepare</h3><p className="housing-muted mt-2">Review repairs, presentation and the option to sell as-is before spending money. Moving or downsizing? <Link className="underline" href="/cleanouts">Cleanouts</Link> and <Link className="underline" href="/estate">estate sales</Link> can be quoted separately.</p></div>
        <div><h3 className="font-semibold">Work back from your move</h3><p className="housing-muted mt-2">Tell Jared when you hope to move. Plan time for preparation, listing photos, showings and the closing date you want to negotiate.</p></div>
        <div><h3 className="font-semibold">Discuss listing services and fees</h3><p className="housing-muted mt-2">Your listing fee is negotiable. Review the services and fee with Jared before signing. {HM_SELLER_COSTS}</p></div>
      </div>
    </section>
    <SellerPricingReview areaLabel={selection.reason==="link" || selection.reason==="saved" ? areaLabel : ""}/>
    <footer className="border-t border-(--tolley-line) py-5 text-sm"><p>{HM_AGENT_NAME} · {HM_COMPANY} · {HM_BROKERAGE}</p><p className="mt-2"><Link href="/homes" className="underline">Seller representation and service areas</Link> · <a className="underline" href={"tel:+1"+HM_CONTACT_PHONE.replace(/\D/g,"")}>Call Jared at {HM_CONTACT_PHONE}</a></p></footer>
  </main>;
}
