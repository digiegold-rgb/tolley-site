import { auth } from "@/auth";
import { redirect } from "next/navigation";
import PrivateWorkspace from "@/components/leads/PrivateWorkspace";
export const metadata={title:"My account & agent verification | T-Agent",robots:{index:false,follow:false}};
export const dynamic = "force-dynamic";
export default async function Page() { const s = await auth(); if (!s?.user?.id || s.mfaRequired)
    redirect("/login?callbackUrl=%2Fleads%2Faccount"); return <PrivateWorkspace />; }
