import {requireOwnerTool} from '@/lib/leads/owner-tool-auth';
import {listDossiers} from '@/lib/client-dossiers/store';
import {HousingFrame} from '@/components/housing/housing-frame';
import {prisma} from '@/lib/prisma';
import Workspace from './workspace';
export const dynamic='force-dynamic';
export const metadata={title:'Client property dossiers | Tolley HQ',robots:{index:false,follow:false}};
export default async function Page({native=false,searchParams}:{native?:boolean;searchParams:Promise<{inquiry?:string}>}){
 const session=await requireOwnerTool(native?'/leads/client-dossiers':'/hq/client-dossiers'),params=await searchParams;
 const rows=await listDossiers(session.user!.id!);
 const inquiry=params.inquiry&&params.inquiry.length<=128?await prisma.leadAction.findFirst({where:{id:params.inquiry,OR:[{subsite:'housing',action:'ask_about_my_home'},{subsite:'homes',action:'request_realtor_consult'}]},select:{id:true,name:true}}):null;
 return <HousingFrame workspace={native?'/leads/client-dossiers':'/hq/client-dossiers'}><main className="housing-container space-y-6 py-8"><h1 className="text-3xl">Client property dossiers</h1><p>Prepare a requested property analysis, review an appointment invitation, and record what happens next. Latest 75 dossiers for your owner account.</p>
 <Workspace endpoint={native?'/api/leads/client-dossiers':undefined} rows={rows.map(r=>({...r,createdAt:r.createdAt.toISOString(),updatedAt:r.updatedAt.toISOString(),approvedAt:r.approvedAt?.toISOString()||null}))} today={new Date().toISOString().slice(0,10)} prefill={{inquiryId:inquiry?.id||null,name:inquiry?.name||''}}/>
 <p>Research basis: <a className="underline" href="https://www.freddiemac.com/pmms">Freddie Mac PMMS methodology</a> and <a className="underline" href="https://www.consumerfinance.gov/ask-cfpb/what-is-a-payoff-amount-and-is-it-the-same-as-my-current-balance-en-205/">CFPB explanation of principal versus payoff</a>.</p>
 </main></HousingFrame>;
}
