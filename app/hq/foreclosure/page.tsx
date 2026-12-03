import { redirect } from "next/navigation";
import { owner } from "@/lib/foreclosure/http";
import { HousingFrame } from "@/components/housing/housing-frame";
import Workspace from "./workspace";
export const dynamic="force-dynamic";
export const metadata={title:"Foreclosure to close | Tolley HQ",robots:{index:false,follow:false}};
export default async function Page(){try{await owner();}catch{redirect("/hq");}return <HousingFrame workspace="/hq/foreclosure"><Workspace /></HousingFrame>;}
