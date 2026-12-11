import {nativeEnabled} from '@/lib/leads/native-access';
import Link from 'next/link';
import {requireOwnerTool} from '@/lib/leads/owner-tool-auth';
import {propertySession} from '@/lib/leads/property-research-access';
import PropertyResearch from '@/components/leads/property-research';
import Records from '@/components/property-intelligence/research-workspace';
import InvestorPortfolio from '@/components/leads/investor-portfolio';
import Market from '@/components/leads/research-market';
export const dynamic='force-dynamic';
export const metadata={title:'Property intelligence | T-Agent',robots:{index:false,follow:false}};
const views=[['explore','Explore'],['saved','Saved research'],['portfolio','My properties'],['market','Market'],['sources','Data status'],['reviews','Match review']];
export default async function Page({searchParams}:{searchParams:Promise<{leadId?:string;propertyId?:string;view?:string}>}){
 const params=await searchParams;const view=views.some(([v])=>v===params.view)?params.view!:'explore';
 const query=new URLSearchParams({...params,view});
 await requireOwnerTool('/leads/tools/property-intelligence?'+query);await propertySession();
 if(!await nativeEnabled())return <PropertyResearch leadId={params.leadId} initialId={params.propertyId}/>;
 return <section className="space-y-5"><nav className="flex flex-wrap gap-3" aria-label="Property intelligence sections">{views.map(([id,label])=><Link className={'rounded-lg px-3 py-2 '+(view===id?'bg-sky-200 text-slate-900':'bg-white/10')} aria-current={view===id?'page':undefined} key={id} href={'/leads/tools/property-intelligence?'+new URLSearchParams({...params,view:id})}>{label}</Link>)}</nav>
 {view==='explore'&&<PropertyResearch leadId={params.leadId} initialId={params.propertyId}/>}
 {view==='saved'&&<><PropertyResearch leadId={params.leadId} compact/><Records native endpoint="/api/leads/property-intelligence/records" view="saved"/></>}
 {view==='portfolio'&&<InvestorPortfolio/>}
 {view==='market'&&<Market/>}
 {['sources','reviews'].includes(view)&&<><Records key={view} native endpoint="/api/leads/property-intelligence/records" view={view}/>{view==='sources'&&<Link className="block underline" href="/leads/tools/property-intelligence/systems">Connected housing services and access controls →</Link>}</>}
 </section>;
}
