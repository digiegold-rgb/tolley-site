"use client";

import Link from "next/link";
import { type ReactNode } from "react";
import {
  Sidebar,
  SidebarBrand,
  SidebarSection,
  SidebarLink,
  SidebarFooter,
  type SidebarItem,
} from "@/components/ui/Sidebar";

/** Canonical real-estate navigation; legacy bookmarks are handled by routes. */

// Inline icons — small, consistent, no deps.
function I({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      width="16"
      height="16"
      aria-hidden
    >
      {children}
    </svg>
  );
}

const CockpitIcon = (
  <I>
    <rect x="3" y="3" width="7" height="9" rx="1" />
    <rect x="14" y="3" width="7" height="5" rx="1" />
    <rect x="14" y="12" width="7" height="9" rx="1" />
    <rect x="3" y="16" width="7" height="5" rx="1" />
  </I>
);

const PipelineIcon = (
  <I>
    <rect x="3" y="5" width="4" height="14" rx="1" />
    <rect x="10" y="5" width="4" height="8" rx="1" />
    <rect x="17" y="5" width="4" height="11" rx="1" />
  </I>
);

const PeopleIcon = (
  <I>
    <circle cx="9" cy="8" r="3" />
    <path d="M3 20c0-3 2.5-5 6-5s6 2 6 5" />
    <circle cx="17" cy="7" r="2.5" />
    <path d="M15 14.5c1-.3 2-.5 3-.5 2.5 0 3.5 1.5 3.5 3.5" />
  </I>
);

const MarketingIcon = (
  <I>
    <path d="M3 11v3a2 2 0 0 0 2 2h2l6 4V5L7 9H5a2 2 0 0 0-2 2Z" />
    <path d="M16 8a5 5 0 0 1 0 8" />
  </I>
);

const AdminIcon = (
  <I>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.7 1.7 0 0 0 .4 1.9l.1.1a2 2 0 0 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.4 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.4l-.1.1a2 2 0 0 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .4-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.4-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.4l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.4 1.9V9c.5.2 1 .6 1.3 1.1" />
  </I>
);

const SnapIcon = (
  <I>
    <path d="M14.5 4h-5L8 6H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-4l-1.5-2Z" />
    <circle cx="12" cy="13" r="4" />
  </I>
);

const UnclaimedIcon = (
  <I>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v10" />
    <path d="M15.5 9.5c-.8-1-2-1.5-3.5-1.5-2 0-3.5 1-3.5 2.5s1.5 2 3.5 2.5 3.5 1 3.5 2.5-1.5 2.5-3.5 2.5c-1.5 0-2.7-.5-3.5-1.5" />
  </I>
);

const HelpIcon = (
  <I>
    <circle cx="12" cy="12" r="9" />
    <path d="M9.5 9a2.5 2.5 0 0 1 5 0c0 1.5-2.5 2-2.5 3.5" />
    <circle cx="12" cy="17" r=".5" fill="currentColor" />
  </I>
);

const PRIMARY: SidebarItem[] = [
  {
    href: "/leads",
    label: "Today",
    icon: CockpitIcon,
    match: /^\/leads$/,
  },
  {
    href: "/leads/pipeline",
    label: "Pipeline",
    icon: PipelineIcon,
    match: /^\/leads\/(pipeline|crm|deals|showings|comps|dossier)/,
  },
  {
    href: "/leads/people",
    label: "People",
    icon: PeopleIcon,
    match: /^\/leads\/(people|clients|matches|conversations|sms|dashboard)/,
  },
  {
    href: "/leads/marketing",
    label: "Marketing",
    icon: MarketingIcon,
    match: /^\/leads\/(marketing|sequences|email|scripts|content|farm-mail|open-house|fsbo)/,
  },
  {
    href: "/leads/admin",
    label: "Admin",
    icon: AdminIcon,
    match: /^\/leads\/(admin|settings|connects|analytics|workflow|pricing|narrpr)/,
  },
];

const SHORTCUTS: SidebarItem[] = [
  {
    href: "/leads/snap",
    label: "Snap & Know",
    icon: SnapIcon,
    accent: "purple",
  },
  {
    href: "/leads/unclaimed",
    label: "Unclaimed $",
    icon: UnclaimedIcon,
    accent: "emerald",
  },
];

export default function LeadsSidebar({
  tier,
  owner = false,
}: {
  tier?: string | null;
  owner?: boolean;
}) {

  return (
    <Sidebar className="sticky top-0 hidden h-screen shrink-0 overflow-y-auto md:flex">
      <SidebarBrand href="/leads">
        <span className="text-white/80">t-agent</span>
        {tier && (
          <span className="ml-auto rounded-full border border-purple-500/30 bg-purple-500/10 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-purple-300">
            {tier}
          </span>
        )}
      </SidebarBrand>

      <SidebarSection label="Workspace">
        {PRIMARY.map((item) => (
          <SidebarLink key={item.href} item={item} />
        ))}
      </SidebarSection>

      {owner && <SidebarSection label="Research">
        <SidebarLink item={{ href: "/leads/tools", label: "Research & visibility", icon: PeopleIcon, match: /^\/leads\/tools/ }} />
      </SidebarSection>}

      <SidebarSection label="Shortcuts">
        {SHORTCUTS.map((item) => (
          <SidebarLink key={item.href} item={item} />
        ))}
      </SidebarSection>

      <SidebarFooter>
        <Link href="/leads/account" className="flex items-center gap-2 text-sm text-white/65 hover:text-white">My account & verification</Link>
        <Link
          href="/leads/guide"
          className="flex items-center gap-2 text-sm text-white/65 hover:text-white"
        >
          <span className="flex h-4 w-4 items-center justify-center">
            {HelpIcon}
          </span>
          <span>First-week guide</span>
        </Link>
      </SidebarFooter>
    </Sidebar>
  );
}
