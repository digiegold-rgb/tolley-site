"use client";
import { useEffect, useState } from "react";
import type { Evidence } from "@/lib/leads/property-evidence";
export default function EvidenceReview({
  id,
  kind,
  onChange,
}: {
  id: string;
  kind: "mls" | "dossier";
  onChange?: (facts: Evidence[]) => void;
}) {
  const [facts, setFacts] = useState<Evidence[]>([]),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    onChange?.(facts);
  }, [facts, onChange]);
  useEffect(() => {
    let active = true;
    fetch(
      `/api/leads/research-evidence?kind=${kind}&id=${encodeURIComponent(id)}`,
    )
      .then(async (r) => {
        if (!r.ok) throw Error();
        const data = await r.json();
        if (active) setFacts(data.evidence);
      })
      .catch(() => {
        if (active)
          setMessage("Saved verification records could not be loaded.");
      });
    return () => {
      active = false;
    };
  }, [id, kind]);
  return (
    <details className="rounded-xl border border-white/15 p-4">
      <summary className="cursor-pointer font-semibold">
        Record verified evidence
      </summary>
      <p className="my-3 text-sm">
        Save facts you checked against a specific source. This adds a dated
        review record without overwriting imported facts or confirming unrelated
        contact details.
      </p>
      {facts.map((f) => (
        <div className="my-2 border-b border-white/10 p-2 text-sm" key={f.id}>
          <strong>{f.label}</strong>: {f.value}
          <p>
            Owner verified · observed {f.observedAt} · effective{" "}
            {f.effectiveAt || "not recorded"} ·{" "}
            <a
              className="underline"
              href={f.source!}
              target="_blank"
              rel="noreferrer"
            >
              Source
            </a>
          </p>
        </div>
      ))}
      <form
        className="grid gap-3"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget,
            data = new FormData(form);
          setBusy(true);
          try {
            const r = await fetch("/api/leads/research-evidence", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({
                id,
                kind,
                evidence: {
                  label: data.get("label"),
                  value: data.get("value"),
                  source: data.get("source"),
                  observedAt: data.get("observedAt"),
                  effectiveAt: data.get("effectiveAt") || null,
                  confirmed: data.get("confirmed") === "on",
                },
              }),
            });
            if (!r.ok) throw Error((await r.json()).error);
            const saved = await r.json();
            setFacts((a) => [saved.evidence, ...a]);
            form.reset();
            setMessage("Verification saved.");
          } catch (e) {
            setMessage(e instanceof Error ? e.message : "Could not save.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          Fact
          <select name="label" className="block w-full bg-slate-900 p-2">
            {[
              "Owner / representative",
              "Phone",
              "Tax-payment history",
              "Current payoff",
              "Deed",
              "Lien",
              "Other property fact",
            ].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        {[
          ["value", "Value", "text"],
          ["source", "Specific source URL", "url"],
          ["observedAt", "Date checked", "date"],
          ["effectiveAt", "Effective date (optional)", "date"],
        ].map(([name, label, type]) => (
          <label key={name}>
            {label}
            <input
              name={name}
              type={type}
              required={name !== "effectiveAt"}
              maxLength={name === "value" ? 1500 : undefined}
              className="block w-full rounded bg-black/30 p-2"
            />
          </label>
        ))}
        <label>
          <input type="checkbox" name="confirmed" required /> I checked this
          fact and its property/person match against the source.
        </label>
        <button disabled={busy} className="rounded bg-teal-700 p-2">
          Save verification
        </button>
        <p role="status">{message}</p>
      </form>
    </details>
  );
}
