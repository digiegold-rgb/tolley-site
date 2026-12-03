import type { Metadata } from "next";
import Link from "next/link";
import { CopyConnectorUrl } from "@/components/housing/housing-controls";
import { PropertyFooter } from "@/components/housing/property-ui";
import { oauthEnabled } from "@/lib/property-oauth";
import { housingAiApps, HOUSING_CONNECTOR_NAME, HOUSING_CONNECTOR_URL } from "@/lib/housing-connect-guide";
import { CopyHousingPrompt, ShareHousingGuide } from "@/components/housing/connect-actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Connect your assistant | Your KC Homes",
  description: "Choose ChatGPT, Claude, Gemini, Grok or Perplexity. Copy Jared’s home-search connection, sign in by email and approve read-only property tools.",
  alternates: { canonical: "https://www.tolley.io/housing/agents" },
};

export default async function AgentGuide({ searchParams }: { searchParams: Promise<{app?:string}> }) {
  const {app} = await searchParams;
  const selected = housingAiApps.find(provider => provider.id === app);
  const enabled = oauthEnabled();
  const automatic = process.env.PROPERTY_OAUTH_VERIFIED_CUSTOMERS !== "0";
  return (
    <main className="housing-container py-8 sm:py-12">
      <header className="housing-hero">
        <h1>Connect your assistant</h1>
        <p className="mt-4 max-w-2xl text-lg leading-relaxed">
          Explore Kansas City homes with the AI app you already use. Connect Jared’s property tools, then ask about homes, estimated monthly costs, and the places you travel to.
        </p>
        <div className="housing-connect-badges mt-5"><span>Read-only home search</span><span>Email sign-in · no password to create</span>{automatic && <span>No wait for Jared’s approval</span>}</div>
      </header>
      <div className="mx-auto mt-6 max-w-4xl">
        {!enabled && <p className="housing-notice mb-5" role="status">New connections are currently unavailable. You can still browse homes or call Jared.</p>}
        <section className="housing-panel" aria-labelledby="choose-app-title">
          <h2 id="choose-app-title" className="text-xl font-semibold">1. Choose your AI app</h2>
          <p className="housing-muted mt-2">A computer browser is usually easiest for the first setup.</p>
          <nav className="housing-app-choices mt-5" aria-label="AI app setup">
            {housingAiApps.map(provider=><Link key={provider.id} className="housing-app-choice" aria-current={selected?.id===provider.id ? "page":undefined} href={`/housing/agents?app=${provider.id}#setup`}><span aria-hidden="true" className="housing-app-mark">{provider.mark}</span><span>{provider.name}</span></Link>)}
          </nav>
        </section>
        <section id="setup" className="housing-panel mt-5" aria-labelledby="setup-title">
          <h2 id="setup-title" className="text-xl font-semibold">2. {selected ? `Set up ${selected.name}` : "Add the connection"}</h2>
          <p className="mt-4 text-sm">Connection name: <strong>{HOUSING_CONNECTOR_NAME}</strong></p>
          <p className="housing-muted mt-2 text-sm">Server address — paste this into the app’s connector settings:</p>
          <CopyConnectorUrl url={HOUSING_CONNECTOR_URL}/>
          {selected ? <>
            <p className="housing-notice text-sm">{selected.availability}</p>
            <ol className="housing-steps mt-4 space-y-4 leading-7">{selected.steps.map(step=><li key={step}>{step}</li>)}</ol>
            <div className="mt-5 flex flex-wrap items-center gap-4"><a className="housing-primary" href={selected.setupUrl} target="_blank" rel="noreferrer">Open {selected.name} setup <span className="sr-only">in a new tab</span></a><a className="housing-link text-sm underline" href={selected.guideUrl} target="_blank" rel="noreferrer">Official {selected.name} instructions</a></div>
          </> : <p className="housing-muted mt-3">Choose your app above for its setup buttons and instructions. Pasting the address into an ordinary chat message does not install the connection.</p>}
        </section>
        <section className="housing-panel mt-5" aria-labelledby="approval-title">
          <h2 id="approval-title" className="text-xl font-semibold">3. Sign in, approve, and start chatting</h2>
          <p className="mt-3 leading-7">When your AI app opens Tolley, enter your own email and open the sign-in link in your inbox. {automatic ? "Verified customers are eligible automatically; Jared does not have to approve each person." : "Your account needs to be approved by Jared before connecting."} Then choose <strong>Connect read-only property tools</strong> and return to your AI app.</p>
          <p className="housing-muted mt-3 text-sm">Your AI app may also ask you to approve its connection. You stay in control of that decision. This connection can search permitted listings and estimate costs; it cannot send messages or access Jared’s private client records.</p>
          <CopyHousingPrompt/>
        </section>
        <section className="housing-panel mt-5" aria-labelledby="share-guide-title">
          <h2 id="share-guide-title" className="mb-3 text-xl font-semibold">Send this to a friend or client</h2>
          <p className="housing-muted mb-4">Share the setup page, not your personal sign-in email or an authorization link. Everyone connects using their own account.</p>
          <ShareHousingGuide app={selected?.id}/>
        </section>
        <details className="housing-panel mt-5"><summary className="cursor-pointer font-semibold">Need help connecting?</summary>
          <ul className="mt-4 list-disc space-y-3 pl-5 leading-7">
            <li><strong>No “custom connector” option?</strong> Try the provider’s web app. Availability depends on the app, plan, region, and workspace settings.</li>
            <li><strong>Asked for a client ID or secret?</strong> Choose OAuth with automatic / dynamic client registration if offered. Tolley uses DCR; leave manually supplied credentials blank. If your app requires credentials instead, call Jared for help.</li>
            <li><strong>Email link expired?</strong> Restart the connection from your AI app and request a new email. Check spam if it does not arrive.</li>
            <li><strong>Access disabled?</strong> Call Jared. A shared setup link does not override an account restriction.</li>
          </ul>
          <p className="mt-4"><Link className="housing-link underline" href="/housing/search">Browse homes without connecting an AI</Link> · <Link className="housing-link underline" href="/housing/sign-in">Verify your email</Link></p>
          <p className="housing-muted mt-4 text-sm">Provider instructions checked December 3, 2026. The setup buttons open settings; they do not install or approve a connection. Provider availability can change, and Tolley has not been tested inside every provider account. <Link className="housing-link underline" href="/api/housing/property-capabilities">Technical details</Link></p>
        </details>
        <PropertyFooter />
      </div>
    </main>
  );
}
