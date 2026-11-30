"use client";
import EvidenceReview from "./EvidenceReview";
import type { Evidence } from "@/lib/leads/property-evidence";
import { useState } from "react";
import {
  buildEvidence,
  evidenceSummary,
  scenario,
  combineEvidence,
  researchSignals,
  type ListingSignals,
} from "@/lib/leads/property-evidence";
export default function PropertyBriefing({
  result,
  observed,
  address,
  id,
  kind,
  listing = {},
}: {
  listing?: ListingSignals;
  result: unknown;
  observed?: string | null;
  address: string;
  id?: string;
  kind?: "mls" | "dossier";
}) {
  const [verified, setVerified] = useState<Evidence[]>([]);
  const [view, setView] = useState<"seller" | "investor">("seller");
  const [inputs, setInputs] = useState(["", "", "", "", "", ""]);
  const evidence = combineEvidence(buildEvidence(result, observed), verified),
    summary = evidenceSummary(evidence);
  const numbers = inputs.map(Number);
  const output = inputs.every(
    (v, i) =>
      (view === "seller" && i >= 4) ||
      (view === "investor" && i === 1) ||
      v.trim() !== "",
  )
    ? scenario(
        numbers[0],
        numbers[1],
        numbers[2],
        numbers[3],
        numbers[4],
        numbers[5],
      )
    : null;
  const labels = [
    "Sale / resale value ($)",
    "Total debt payoff ($)",
    "Selling costs (%)",
    "Repairs / concessions ($)",
    "Acquisition price ($)",
    "Holding / financing costs ($)",
  ];
  return (
    <section className="space-y-5 rounded-xl border border-teal-400/30 p-5">
      <h2 className="text-xl font-semibold">Property decision briefing</h2>
      <p className="text-sm text-white/70">
        {summary.datedSources} dated source references · {summary.candidates}{" "}
        candidates requiring review. Research priority is not a probability of
        selling. Contact identity:{" "}
        {summary.contactReady
          ? "owner and phone checked; confirm channel eligibility before contacting"
          : "review required"}
        .
      </p>
      <div className="flex gap-3" role="group" aria-label="Analysis view">
        {(["seller", "investor"] as const).map((v) => (
          <button
            key={v}
            aria-pressed={view === v}
            onClick={() => setView(v)}
            className={`rounded-lg p-3 ${view === v ? "bg-teal-700" : "bg-white/10"}`}
          >
            {v === "seller" ? "Seller representation" : "Investor analysis"}
          </button>
        ))}
      </div>
      <p>
        {view === "seller"
          ? "Establish the owner’s goals, current representation, timing, property condition and a defensible pricing range before recommending a sale."
          : "Verify sold comparables, repair scope, title and financing before treating this property as an acquisition opportunity."}
      </p>
      <h3 className="font-semibold">Property-specific research questions</h3>
      <p className="text-sm text-white/60">
        Based on saved listing observations; confirm their currency against the
        source.
      </p>
      <ul className="list-disc pl-5 text-sm">
        {researchSignals(listing).map((signal) => (
          <li className="mb-2" key={signal}>
            {signal}
          </li>
        ))}
        {!researchSignals(listing).length && (
          <li>
            No current listing observations available. Establish property status
            and recent comparable sales first.
          </li>
        )}
      </ul>
      <h3 className="font-semibold">What needs verification</h3>
      <ul className="list-disc pl-5 text-sm">
        {summary.missing.map((v) => (
          <li key={v}>{v}</li>
        ))}
        <li>Confirm owner and contact identity using independent evidence.</li>
        <li>
          Check current listing status and competing listings; historical events
          do not establish current intent.
        </li>
      </ul>
      <details>
        <summary className="cursor-pointer font-semibold">
          Evidence and source gaps ({evidence.length})
        </summary>
        <div className="mt-3 space-y-3">
          {evidence.map((e) => (
            <div
              key={e.id}
              className="rounded border border-white/10 p-3 text-sm"
            >
              <strong>{e.label}</strong>
              <p>{e.value}</p>
              <p className="text-teal-200">{e.status}</p>
              <p>
                Observed: {e.observedAt || "Not recorded"} · Effective:{" "}
                {e.effectiveAt || "Not recorded"}
              </p>
              {e.source ? (
                <a
                  className="underline"
                  href={e.source}
                  target="_blank"
                  rel="noreferrer"
                >
                  Inspect source
                </a>
              ) : (
                <p>Source not attached; verify before relying on this.</p>
              )}
            </div>
          ))}
        </div>
      </details>
      <details>
        <summary className="cursor-pointer font-semibold">
          Compare financial assumptions
        </summary>
        <p className="my-3 text-sm">
          Enter your own verified figures or explicitly assumed values. These
          scenarios are not a payoff statement, appraisal, or offer. Enter 0 for
          costs that do not apply.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          {labels.map((label, i) =>
            (view === "seller" && i >= 4) ||
            (view === "investor" && i === 1) ? null : (
              <label key={label} className="text-sm">
                {label}
                <input
                  type="number"
                  min="0"
                  max={i === 2 ? 100 : undefined}
                  value={inputs[i]}
                  onChange={(e) =>
                    setInputs((a) =>
                      a.map((v, j) => (i === j ? e.target.value : v)),
                    )
                  }
                  className="mt-1 block w-full rounded bg-black/30 p-2"
                />
              </label>
            ),
          )}
        </div>
        <p className="mt-3">
          {output
            ? `${view === "seller" ? "Estimated seller proceeds" : "Estimated investor margin"}: $${Math.round(view === "seller" ? output.sellerNet : output.investorMargin).toLocaleString()}`
            : "Complete all assumptions to calculate."}
        </p>
      </details>
      <label className="block font-semibold">
        Consultation draft — review and personalize
        <textarea
          className="mt-2 block min-h-32 w-full rounded bg-black/30 p-3 text-sm font-normal"
          key={view}
          defaultValue={
            view === "seller"
              ? `Regarding ${address}: I can help you compare selling now, preparing the property first, or holding. If a conversation would be useful, what are your goals and timing?`
              : `Regarding ${address}: I would like to understand the property’s condition and your preferred timing before discussing any potential offer. Would a conversation be useful?`
          }
        />
      </label>
      <p className="text-sm text-white/60">
        Draft only. Confirm the recipient and an appropriate contact channel
        before use. No message is sent.
      </p>
      {id && kind && (
        <EvidenceReview id={id} kind={kind} onChange={setVerified} />
      )}
    </section>
  );
}
