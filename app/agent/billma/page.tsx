import {ThemeSwitch} from '@/components/leads/theme/ThemeProvider';
import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import InvestorResearch from '@/components/leads/investor-research';
import {readPublicInvestorShare} from '@/lib/leads/investor-share';
import {PROPERTY_NOTICE,propertyDisplayNotice} from '@/lib/property-public';
export const dynamic='force-dynamic';
export const revalidate=0;
export const metadata:Metadata={title:'Bill’s Kansas City Rental Study | T-Agent',description:'Explore Kansas City area evidence and test single-family rental scenarios.',robots:{index:false,follow:false,noarchive:true},referrer:'no-referrer',alternates:{canonical:'https://www.tolley.io/agent/billma'}};
export default async function Page(){
 const study=await readPublicInvestorShare();if(!study)notFound();
 return <main className="min-h-screen bg-slate-950 text-white"><div className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-8 sm:py-12">
  <div className="flex justify-end"><ThemeSwitch/></div><header className="rounded-2xl border border-teal-300/25 bg-gradient-to-br from-teal-950 to-slate-950 p-6 sm:p-10"><a href="/agent" className="text-sm font-semibold uppercase tracking-widest text-teal-300">Tolley · T-Agent</a><p className="mt-8 text-sm text-teal-200">Prepared for Bill</p><h1 className="mt-2 max-w-3xl text-3xl font-semibold leading-tight sm:text-5xl">Your Kansas City rental study.</h1><p className="mt-5 max-w-3xl text-lg leading-relaxed text-white/75">Explore single-family homes across price ranges. Study rental demand, vacancy, household growth and market history, then test the numbers with your own assumptions.</p><nav aria-label="Study sections" className="mt-7 flex flex-wrap gap-3 text-sm"><a className="rounded-full border border-white/25 px-4 py-2" href="#area-evidence">Explore areas</a><a className="rounded-full border border-white/25 px-4 py-2" href="#investment-scenarios">Test the numbers</a><a className="rounded-full border border-white/25 px-4 py-2" href="#property-research">Compare homes</a></nav><p className="mt-6 text-xs text-white/50">Anyone with this link can view this study. Calculator changes stay in your browser tab.</p></header>
  <InvestorResearch report={study}/>
  <footer className="space-y-3 border-t border-white/15 pt-6 text-xs leading-relaxed text-white/50"><p>{PROPERTY_NOTICE}</p>{study.listingCheckedAt&&<p>{propertyDisplayNotice(study.listingCheckedAt)}</p>}<p><a className="underline" href="/housing/property-terms">Property data terms</a> · <a className="underline" href="/privacy">Privacy</a></p></footer>
 </div></main>;
}
