import type { Metadata } from "next";
import Link from "next/link";
import { CopyConnectorUrl } from "@/components/housing/housing-controls";
import { PropertyFooter } from "@/components/housing/property-ui";
import { propertyAgentsEnabled } from "@/lib/property-store";

const connectorUrl = "https://www.tolley.io/api/property-mcp";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Connect your assistant | Your KC Homes",
  description: "Connect a compatible assistant to read-only Kansas City property facts, with source dates and listing attribution.",
  alternates: { canonical: "https://www.tolley.io/housing/agents" },
};

export default function AgentGuide() {
  const enabled = propertyAgentsEnabled();
  return (
    <main className="housing-container py-8 sm:py-12">
      <header className="housing-hero">
        <h1>Connect your assistant</h1>
        <p className="mt-4 max-w-2xl text-lg leading-relaxed">
          Use a compatible assistant to search Kansas City homes, check a listing, or compare up to three homes. Access is read-only and requires a verified customer account.
        </p>
      </header>
      <div className="mx-auto mt-6 max-w-4xl">
        <section className="housing-panel" aria-labelledby="connector-title">
          <h2 id="connector-title" className="mb-3 text-xl font-semibold">T-Agent Property Facts</h2>
          <CopyConnectorUrl url={connectorUrl} />
          <p className="housing-notice text-sm" role="status">
            {enabled ? "Connector access is available to eligible customers using a compatible assistant host." : "Setup is available for reference while assistant access is being reviewed."}
          </p>
        </section>
        <section className="housing-panel mt-5" aria-labelledby="setup-title">
          <h2 id="setup-title" className="text-xl font-semibold">Set up in your assistant</h2>
          <ol className="housing-steps mt-4 space-y-4 leading-7">
            <li><strong>Add a remote MCP connector</strong> in your assistant’s settings. Name it T-Agent Property Facts and paste the connector URL.</li>
            <li><strong>Choose OAuth</strong> with automatic client registration. Leave the client ID and secret blank. The assistant opens the Tolley sign-in page.</li>
            <li><strong>Sign in with your verified Tolley account</strong> and approve read-only access. Return to your assistant and enable the connector for your conversation.</li>
          </ol>
        </section>
        <section className="housing-panel mt-5" aria-labelledby="example-title">
          <h2 id="example-title" className="text-xl font-semibold">Try a property search</h2>
          <p className="housing-muted mt-3 leading-7">“Find homes in Independence under $350,000 with at least three bedrooms. For each listing, include its brokerage, source link and the time the feed was checked.”</p>
          <p className="housing-muted mt-3 leading-7">Comparisons can include estimated monthly costs based on your assumptions and map links to destinations you choose.</p>
          <p className="mt-4 text-sm">
            <Link className="housing-link underline" href="/api/housing/property-capabilities">Technical connection details</Link>
          </p>
        </section>
        <PropertyFooter />
      </div>
    </main>
  );
}
