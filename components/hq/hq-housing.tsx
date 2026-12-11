"use client";
import Link from "next/link";

import { useState } from "react";
import { HOUSING_CONNECT_GUIDE } from "@/lib/housing-connect-guide";

export const HOUSING_AGENT_GUIDE = "/research/your-kc-homes-agent-guide-2026-12.html";
export const HOUSING_AGENT_PDF = "/research/your-kc-homes-agent-guide-2026-12.pdf";

const ownerTools = [
  { name: "Spark Live", href: "/leads/tools/spark", label: "Watch lead research", description: "Follow Spark health, recorded lead checks, the research queue, and work that needs your review." },
  { name: "Client property dossiers", href: "/hq/client-dossiers", label: "Prepare analysis", description: "Record a client’s request, review property and loan scenarios with sources, prepare an appointment invitation and save outcomes." },
  { name: "Housing intelligence", href: "/hq/housing-intelligence", label: "Open intelligence", description: "Check the listing feed and Spark health, review parcel and recorded mortgage evidence, manage AI access, and record inquiry outcomes." },
  { name: "Metro property research", href: "/hq/property-intelligence", label: "Explore the private inventory", description: "Search county parcels, review MLS matches, track source health and save property research." },
  { name: "Shared buyer comparisons", href: "/hq/housing-workspaces", label: "Review buyer workspaces", description: "See the homes, cost assumptions and destinations buyers chose to save and share with you." },
  { name: "Foreclosure to close", href: "/hq/foreclosure", label: "Open foreclosure workspace", description: "Review source notices, research and transaction stages. Contact and outreach actions keep their existing review requirements." },
  { name: "Property research", href: "/leads/tools/mls", label: "Open property research", description: "Work with MLS research and the evidence available to your owner account. Missing costs and ownership facts remain unknown." },
];

const clientTools = [
  { name: "Find homes", href: "/housing/search", description: "Search permitted listings by location, budget and bedrooms, with source links and dates." },
  { name: "Compare homes & daily travel", href: "/housing/compare", description: "Explore monthly cost scenarios and directions to the places that matter to a buyer." },
  { name: "Connect an AI assistant", href: "/housing/agents", description: "Choose an AI app, copy the server address, verify an email and approve read-only access." },
  { name: "Market updates", href: "/housing", description: "Explore the published local market information and reach out to Jared about the next step." },
];

export function HqHousing() {
  const [copyState, setCopyState] = useState<"idle" | "copied" | "fallback">("idle");
  async function copyClientLink() {
    try { await navigator.clipboard.writeText(HOUSING_CONNECT_GUIDE); setCopyState("copied"); }
    catch { setCopyState("fallback"); }
  }
  return <section className="hq-housing" aria-labelledby="hq-housing-title">
    <header className="hq-housing-hero">
      <div><p className="hq-housing-eyebrow">Your KC Homes · Owner workspace</p>
        <h1 id="hq-housing-title">Housing</h1>
        <p>Review your private research and buyer comparisons, or send a client the tools to start exploring homes.</p></div>
      <div className="hq-housing-actions"><Link className="btn" href="/leads">Back to T-Agent Today</Link>
        <button className="btn btn-primary" onClick={copyClientLink}>Copy client setup link</button>
        <a className="btn" href="/housing/agents">Open client setup</a>
      </div>
      {copyState === "copied" && <p role="status">Client setup link copied. Send it by text or email.</p>}
      {copyState === "fallback" && <label>Copy this client link<input aria-label="Client setup link" readOnly value={HOUSING_CONNECT_GUIDE} onFocus={event=>event.currentTarget.select()}/></label>}
    </header>

    <aside className="hq-housing-guide" aria-labelledby="housing-office-guide">
      <div><h2 id="housing-office-guide">Show another agent what we built</h2>
        <p>A practical guide to the client experience, agent benefits, a five-minute demo and the current limits. Safe to share; no private client records.</p></div>
      <div className="hq-housing-actions"><Link className="btn" href="/leads">Back to T-Agent Today</Link>
        <a className="btn btn-primary" href={HOUSING_AGENT_GUIDE} target="_blank" rel="noopener noreferrer">Read agent guide</a>
        <a className="btn" href={HOUSING_AGENT_PDF} target="_blank" rel="noopener noreferrer">Open / download PDF</a>
      </div>
    </aside>

    <section aria-labelledby="housing-owner-tools"><h2 id="housing-owner-tools">Your private workspace</h2>
      <p className="hq-housing-note">Owner sign-in is required. Sharing the client setup link or the guide does not grant access here.</p>
      <div className="hq-housing-grid">{ownerTools.map(tool=><article className="hq-housing-card" key={tool.href}>
        <h3>{tool.name}</h3><p>{tool.description}</p><a href={tool.href}>{tool.label} →</a>
      </article>)}</div>
    </section>

    <section aria-labelledby="housing-client-tools"><h2 id="housing-client-tools">Client tools you can share</h2>
      <div className="hq-housing-grid">{clientTools.map(tool=><article className="hq-housing-card" key={tool.href}>
        <h3><a href={tool.href}>{tool.name} →</a></h3><p>{tool.description}</p>
      </article>)}</div>
      <p className="hq-housing-note">Verified customers can approve their own AI connection. Their app must support custom connectors. Calls and inquiries currently go to Jared; separate agent branding, lead assignment and private team access are not configured.</p>
    </section>
  </section>;
}
