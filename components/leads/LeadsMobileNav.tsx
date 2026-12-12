import Link from "next/link";

export default function LeadsMobileNav({ owner }: { owner: boolean }) {
  return (
    <nav aria-label="Mobile workspace" className="flex flex-wrap gap-4 border-b border-white/10 px-4 py-3 text-sm text-white/75 md:hidden">
                  <Link href="/leads">Today</Link><Link href="/leads/pipeline">Pipeline</Link><Link href="/leads/people">People</Link><Link href="/leads/marketing">Marketing</Link><Link href="/leads/admin">Admin</Link><Link href="/leads/snap">Snap &amp; Know</Link><Link href="/leads/unclaimed">Unclaimed Funds</Link><Link href="/leads/guide">First-week guide</Link>
                  {owner && <Link href="/leads/tools" className="text-teal-200">Research &amp; visibility</Link>}
                </nav>
  );
}
