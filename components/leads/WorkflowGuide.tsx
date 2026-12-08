import Link from "next/link";
export default function WorkflowGuide({owner = false}: {owner?: boolean}) {
  return <section aria-label="How your workspace connects" className="rounded-xl border border-white/15 p-4 text-sm">
    <h2 className="font-semibold">From a request to a result</h2>
    <p className="mt-2 text-white/70">Review the source and identity, save the opportunity, follow up, then record the result and next promise.</p>
    <nav className="mt-3 flex flex-wrap gap-4">
      <Link href="/leads/overview">Research</Link><Link href="/leads/people">People &amp; opportunities</Link>
      <Link href="/leads">Today’s follow-ups</Link><Link href="/leads/pipeline?view=tasks">All tasks</Link><Link href="/leads/deals">Deals &amp; results</Link>
      {owner && <><Link href="/leads/seller-engine">Seller acquisition</Link><Link href="/leads/tools/mls">MLS evidence</Link><Link href="/hq?tab=inbound">Website inquiries in HQ</Link></>}
    </nav>
  </section>;
}
