import Link from "next/link";
import {requireOwnerTool} from '@/lib/leads/owner-tool-auth';
import {prisma} from '@/lib/prisma';
import {HousingFrame} from '@/components/housing/housing-frame';
import Controls from './controls';
import Coordinator from './coordinator';
export const dynamic='force-dynamic';
export const metadata={title:'KC acquisition | Tolley HQ',robots:{index:false,follow:false}};
export default async function Page({native=false}:{native?:boolean}){
 await requireOwnerTool(native?'/leads/seller-engine/outcomes':'/hq/housing-acquisition');
 const rows=await prisma.$queryRaw<Array<{id:string;name:string|null;phone:string|null;email:string|null;structured:unknown;outcome:string;createdAt:Date}>>`SELECT h.id,a.name,a.phone,a.email,a.structured,h.outcome,h."createdAt" FROM "HousingAcquisition" h JOIN "LeadAction" a ON a.id=h.id ORDER BY h."createdAt" DESC LIMIT 100`;
 const control=await prisma.$queryRaw<{paused:boolean;replyCheckedAt:Date|null}[]>`SELECT paused,"replyCheckedAt" FROM "HousingAcquisitionControl" WHERE id='owner'`;
 const queue=await prisma.$queryRaw<{status:string;count:number}[]>`SELECT status,count(*)::int AS count FROM "HousingDelivery" GROUP BY status`;
 const campaigns=await prisma.$queryRaw<{campaign:string;inquiries:number;conversations:number;appointments:number}[]>`SELECT COALESCE(a.attribution->>'campaignName','unknown') AS campaign,count(*)::int AS inquiries,count(*) FILTER (WHERE h."conversationAt" IS NOT NULL)::int AS conversations,count(*) FILTER (WHERE h."appointmentAt" IS NOT NULL)::int AS appointments FROM "HousingAcquisition" h JOIN "LeadAction" a ON a.id=h.id WHERE h."createdAt">now()-interval '7 days' GROUP BY 1`;
 return <HousingFrame workspace={native?'/leads/seller-engine/outcomes':'/hq/housing-acquisition'}><main className="housing-container space-y-6 py-8"><h1 className="text-3xl">KC acquisition</h1>
 <Coordinator native={native}/>
 <section className="housing-panel space-y-3"><p>Email automation: {process.env.HOUSING_EMAIL_ENABLED==='1'?'configured':'deployment flag off'} · intake: {process.env.HOUSING_ACQUISITION_ENABLED==='1'?'enabled':'deployment flag off'}.</p><Controls endpoint={native?'/api/leads/housing-acquisition':undefined} paused={control[0]?.paused!==false}/><p>{queue.map(q=>`${q.count} ${q.status}`).join(' · ')||'No queued emails'}</p><p>Uncertain delivery requires provider review. Recording a reply, bounce, conversation, appointment or closure stops automation for that inquiry. Mailbox last checked: {control[0]?.replyCheckedAt?.toISOString() || "not connected"}. Follow-up pauses when that scan is more than ten minutes old.</p></section>
 <section className="housing-panel"><h2 className="text-xl">Last seven days by campaign</h2><p>Confirmed outcomes are owner recorded. Clicks are not calls. Unknown attribution stays unknown.</p><table className="w-full"><thead><tr><th>Campaign</th><th>Inquiries</th><th>Conversations</th><th>Appointments</th></tr></thead><tbody>{campaigns.map(c=><tr key={c.campaign}><td>{c.campaign}</td><td>{c.inquiries}</td><td>{c.conversations}</td><td>{c.appointments}</td></tr>)}</tbody></table></section>
 <section className="space-y-4"><h2 className="text-xl">Latest inquiries</h2>{rows.map(r=><article key={r.id} id={`inquiry-${r.id}`} className="housing-panel space-y-3"><h3>{r.name||'Housing inquiry'} · {r.createdAt.toISOString().slice(0,10)} · {r.outcome}</h3><p>{r.phone && <a href={`tel:${r.phone.replace(/[^+0-9]/g,'')}`}>{r.phone}</a>} {r.email && <a href={`mailto:${r.email}`}>{r.email}</a>}</p><pre className="whitespace-pre-wrap text-sm">{JSON.stringify(r.structured,null,2)}</pre><Controls endpoint={native?'/api/leads/housing-acquisition':undefined} id={r.id}/><Link href="/leads">Open T-Agent follow-ups</Link><p><Link className="underline" href={`${native?'/leads/client-dossiers':'/hq/client-dossiers'}?inquiry=${encodeURIComponent(r.id)}`}>Prepare a requested property analysis</Link></p></article>)}</section></main></HousingFrame>;
}
