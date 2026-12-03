import { auth } from "@/auth";
import { PropertyFooter } from "@/components/housing/property-ui";
import type { Metadata } from "next";
import { buyerHomeId } from "@/lib/buyer-workspace";
import { verifiedBuyer, readBuyerWorkspace } from "@/lib/buyer-workspace-store";
import { BuyerComparison } from "./buyer-comparison";
export const dynamic="force-dynamic";
export const metadata:Metadata={title:"Compare homes | Your KC Homes",robots:{index:false,follow:false}};
export default async function ComparePage({searchParams}:{searchParams:Promise<{mlsId?:string|string[]}>}) {
  const id=await verifiedBuyer();
  const signedIn=!!id || !!(await auth())?.user;
  const saved=id ? await readBuyerWorkspace(id) : {settings:{homes:[],destinations:[]},revision:0};
  const incoming=(await searchParams).mlsId ?? [];
  const homes=[...saved.settings.homes];
  for (const value of (Array.isArray(incoming)?incoming:[incoming]).slice(0,3)) {
    if (homes.length<3 && buyerHomeId.safeParse(value).success && !homes.some(h=>h.mlsId===value)) homes.push({mlsId:value,costs:{}});
  }
  return <main className="housing-container py-8">
    <h1 className="text-4xl font-semibold">Compare homes</h1>
    <p className="my-4">Compare up to three homes, estimate monthly costs and check routes to places you choose.</p>
    <BuyerComparison signedIn={signedIn} routing={!!id && process.env.HOUSING_ROUTE_ESTIMATES_ENABLED==="1" && !!process.env.GOOGLE_MAPS_API_KEY} verified={!!id} revision={saved.revision} initial={{...saved.settings,homes}}/>
    <PropertyFooter/>
  </main>;
}
