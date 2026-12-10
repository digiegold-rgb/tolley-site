import Link from 'next/link';
import IntelligenceBrief from './intelligence-brief';
import InvestorResearch from './investor-research';
import type {readInvestorReport} from '@/lib/leads/investor-research';

export default function LeadIntelligence({metadata,research,leadId}:{metadata:unknown;research:Awaited<ReturnType<typeof readInvestorReport>>|null;leadId:string}){
 return <div className="space-y-6">
  <section aria-labelledby="lead-brief-heading" className="rounded-xl border border-white/15 p-5">
   <h2 id="lead-brief-heading" className="text-xl font-semibold">Latest inquiry brief</h2>
   <IntelligenceBrief metadata={metadata}/>
  </section>
  {research&&<section id="investment-research" aria-labelledby="investment-heading" className="scroll-mt-20 space-y-5">
   <header className="rounded-xl border border-teal-400/25 p-5">
    <h2 id="investment-heading" className="text-xl font-semibold">Investment study</h2>
    <p className="mt-2 text-sm text-white/65">Email criteria, area evidence, MLS candidates and editable investment scenarios for this lead. The saved study stays available; source dates and notices show whether listing details are current.</p>
    <Link className="mt-3 inline-block text-sm text-teal-300 underline" href={'/leads/investor-research?leadId='+encodeURIComponent(leadId)}>Open full-width study</Link>
   </header>
   {research.notice&&<p role="status" className="rounded-xl border border-amber-400/30 p-4 text-amber-100">{research.notice}</p>}
   {research.mandate.review.map(r=><p key={r} className="text-amber-100">{r}</p>)}
   {research.report&&<InvestorResearch report={research.report}/>}
  </section>}
 </div>;
}
