import PropertyResearch from "@/components/leads/property-research";
import {researchFeatureEnabled} from "@/lib/leads/property-research-access";
import Link from 'next/link';
import {prisma} from '@/lib/prisma';
import {requireOwnerTool} from '@/lib/leads/owner-tool-auth';
import {readInvestorReport} from '@/lib/leads/investor-research';
import InvestorResearch from '@/components/leads/investor-research';
export const dynamic='force-dynamic';
export default async function Page({searchParams}:{searchParams:Promise<{leadId?:string}>}){
 const session=await requireOwnerTool('/leads/investor-research');const sub=await prisma.leadSubscriber.findUnique({where:{userId:session.user!.id!}});
 if(!sub||sub.status!=='active')return <p>Activate your owner workspace in Today.</p>;
 const {leadId}=await searchParams;
 const rows=await prisma.crmActivity.findMany({where:{subscriberId:sub.id,type:{in:['investor_research','property_research']}},select:{leadId:true},take:100});
 const leads=await prisma.lead.findMany({where:{ownerSubscriberId:sub.id,id:{in:rows.map(r=>r.leadId).filter((id):id is string=>!!id)}},select:{id:true,ownerName:true}});
 let data:Awaited<ReturnType<typeof readInvestorReport>>|null=null;
 if(leadId){try{data=await readInvestorReport(sub.id,leadId);}catch{data=null;}}
 return <main className="mx-auto max-w-7xl space-y-6 p-4 sm:p-8"><header><p className="text-sm uppercase tracking-widest text-teal-300">T-Agent · Investment research</p><h1 className="mt-3 text-3xl font-semibold">Find the homes worth investigating.</h1><p className="mt-3 max-w-3xl text-white/65">Your client’s correspondence starts a Kansas City rental study. Compare housing demand, market history and property economics across price bands before choosing a shortlist.</p><nav className="mt-4 flex gap-5 text-teal-300"><Link href="/leads">Today</Link><Link href="/leads/seller-engine">Lead briefs</Link></nav></header>
 <nav className="flex flex-wrap gap-3" aria-label="Investor reports">{leads.map(l=><Link key={l.id} className="rounded-lg border border-white/20 px-4 py-2 text-teal-200" href={'/leads/investor-research?leadId='+encodeURIComponent(l.id)}>{l.ownerName||'Investor'}</Link>)}</nav>
 {!leadId&&<p className="text-white/65">{leads.length?'Choose an investor to open the study.':'Research will appear after a qualifying single-family, long-term rental inquiry is processed.'}</p>}
 {leadId&&!data&&<p>The MLS report is unavailable or research is suppressed. Property shortlists are shown separately below.</p>}
 {data&&<><h2 className="text-2xl font-semibold">{data.lead.ownerName}</h2>{data.notice&&<p role="status" className="rounded-xl border border-amber-400/30 p-4 text-amber-100">{data.notice}</p>}{data.mandate.review.map(r=><p key={r} className="text-amber-100">{r}</p>)}{data.report&&<InvestorResearch report={data.report}/>}</>}
 {await researchFeatureEnabled().catch(()=>false)&&<PropertyResearch compact leadId={leadId}/>}
 </main>;
}
