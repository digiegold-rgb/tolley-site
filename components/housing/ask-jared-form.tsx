"use client";
import { CONSENT_TEXT } from "@/lib/acquisition/policy";
import { visitorSessionId } from "@/lib/lead-capture-client";

import { HeardAbout } from "@/components/discovery/inquiry";
import { browserAttribution } from "@/lib/discovery-browser";
import { useId, useState } from "react";

type FormStatus = "idle" | "submitting" | "success" | "error";

const INTENTS = [
  { value: "curious_value", label: "What's my home worth?" },
  { value: "selling", label: "Thinking about selling" },
  { value: "buying", label: "Looking to buy" },
  { value: "investing", label: "Investing in KC" },
];

const TIMELINES = [
  { value: "asap", label: "ASAP" },
  { value: "30_days", label: "Within 30 days" },
  { value: "90_days", label: "Within 90 days" },
  { value: "exploring", label: "Just exploring" },
];

export function AskJaredForm({property,initialNotes}: {property?: {address:string;zip:string;mlsId:string};initialNotes?:string} = {}) {
  const fieldId = useId();
  const [requestId] = useState(() => crypto.randomUUID());
  const [emailUpdates, setEmailUpdates] = useState(false);
  const [preferredContact, setPreferredContact] = useState("phone");
  const [budgetMax, setBudgetMax] = useState("");
  const [minBeds, setMinBeds] = useState("");
  const [city, setCity] = useState("");
  const [propertyState, setPropertyState] = useState("MO");
  const [intent, setIntent] = useState(property ? "buying" : "curious_value");
  const [timeline, setTimeline] = useState("exploring");
  const [zip, setZip] = useState(property?.zip || "");
  const [address, setAddress] = useState(property?.address || "");
  const [reported, setReported] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [notes, setNotes] = useState(initialNotes ?? (property ? `I'd like to ask about MLS ${property.mlsId}.` : ""));
  const [status, setStatus] = useState<FormStatus>("idle");
  const [errorMsg, setErrorMsg] = useState("");
  const [receipt, setReceipt] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (status === "submitting") return;
    if (!email.trim() && !phone.trim()) {
      setStatus("error");
      setErrorMsg("Leave an email or phone number so Jared can get back to you.");
      return;
    }
    setStatus("submitting");
    setErrorMsg("");
    try {
      const res = await fetch("/api/lead/action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestId,
          sessionId: visitorSessionId(),
          attribution: browserAttribution(reported),
          subsite: "housing",
          action: "ask_about_my_home",
          contact: {
            name: name.trim() || undefined,
            email: email.trim() || undefined,
            phone: phone.trim() || undefined,
          },
          fields: {
            acquisition: { emailUpdates, preferredContact, city: city || undefined, state: propertyState, budgetMax: budgetMax ? Number(budgetMax) : undefined, minBeds: minBeds ? Number(minBeds) : undefined },
            intent,
            timeline,
            zip: zip.trim() || undefined,
            address: address.trim() || undefined,
            notes: notes.trim() || undefined,
            // traffic-source attribution (?ref=pinterest / ?ref=circle) — shows
            // in /hq lead details; extra fields pass manifest validation
            ref:
              new URLSearchParams(window.location.search).get("ref") ||
              undefined,
          },
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setStatus("error");
        setErrorMsg(
          (data && typeof data.error === "string" && data.error) ||
            "Something went wrong — try again in a minute.",
        );
        return;
      }
      setReceipt(data?.receiptToken ?? null);
      setStatus("success");
    } catch (err) {
      setStatus("error");
      setErrorMsg(
        `Couldn't reach the server (${err instanceof Error ? err.message : "network error"}).`,
      );
    }
  }

  if (status === "success") {
    return (
      <div className="housing-notice p-8 text-center">
        <p className="text-lg font-semibold">Got it — Jared reads every one of these.</p>
        <p className="mt-2 text-sm opacity-80">
          Your request is saved. Jared can follow up using the contact details you provided.
        </p>
        {receipt ? <p className="mt-3 text-xs opacity-50">Ref: {receipt}</p> : null}
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="grid gap-4">
      <div>
        <span className="mb-2 block text-sm font-medium">What can Jared help with?</span>
        <div className="grid gap-2 sm:grid-cols-2">
          {INTENTS.map((opt) => (
            <label
              key={opt.value}
              className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2.5 text-sm transition ${
                intent === opt.value
                  ? "border-(--tolley-accent) bg-(--tolley-raised) text-(--tolley-text)"
                  : "border-(--tolley-line)"
              }`}
            >
              <input
                type="radio"
                name="housing-intent"
                value={opt.value}
                className="accent-(--tolley-accent)"
                checked={intent === opt.value}
                onChange={() => setIntent(opt.value)}
              />
              {opt.label}
            </label>
          ))}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor={`${fieldId}-zip`} className="mb-1.5 block text-sm font-medium">
            Property ZIP
          </label>
          <input
            id={`${fieldId}-zip`}
            type="text"
            inputMode="numeric"
            maxLength={5}
            value={zip}
            onChange={(e) => setZip(e.target.value.replace(/\D/g, ""))}
            placeholder="64052"
            className="w-full rounded-lg border border-zinc-300 px-3.5 py-2.5 text-sm dark:border-zinc-700"
          />
        </div>
        <div>
          <label htmlFor={`${fieldId}-timeline`} className="mb-1.5 block text-sm font-medium">
            Timeline
          </label>
          <select
            id={`${fieldId}-timeline`}
            value={timeline}
            onChange={(e) => setTimeline(e.target.value)}
            className="w-full rounded-lg border border-zinc-300 px-3.5 py-2.5 text-sm dark:border-zinc-700"
          >
            {TIMELINES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <label htmlFor={`${fieldId}-address`} className="mb-1.5 block text-sm font-medium">
          Address <span className="opacity-50">(optional — for a sharper answer)</span>
        </label>
        <input
          id={`${fieldId}-address`}
          type="text"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          placeholder="123 Main St, Independence, MO"
          autoComplete="street-address"
          className="w-full rounded-lg border border-zinc-300 px-3.5 py-2.5 text-sm dark:border-zinc-700"
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Your name"
          autoComplete="name"
          aria-label="Your name"
          className="w-full rounded-lg border border-zinc-300 px-3.5 py-2.5 text-sm dark:border-zinc-700"
        />
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Email"
          autoComplete="email"
          aria-label="Email"
          className="w-full rounded-lg border border-zinc-300 px-3.5 py-2.5 text-sm dark:border-zinc-700"
        />
        <input
          type="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="Phone"
          autoComplete="tel"
          aria-label="Phone"
          className="w-full rounded-lg border border-zinc-300 px-3.5 py-2.5 text-sm dark:border-zinc-700"
        />
      </div>
      <p className="-mt-2 text-xs opacity-50">Email or phone — at least one.</p>

      <textarea
        rows={3}
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        placeholder="Anything else? (condition, situation, questions)"
        aria-label="Notes"
        className="w-full resize-y rounded-lg border border-zinc-300 px-3.5 py-2.5 text-sm dark:border-zinc-700"
      />

      <label className="grid gap-2">Preferred contact method<select value={preferredContact} onChange={e=>setPreferredContact(e.target.value)} className="rounded border p-3"><option value="phone">Phone</option><option value="email">Email</option></select></label>
      {(intent === "buying" || intent === "investing") && <fieldset className="grid gap-3 sm:grid-cols-2"><legend>Optional search preferences</legend>
        <label>City<input className="block w-full rounded border p-3" value={city} maxLength={100} onChange={e=>setCity(e.target.value)}/></label>
        <label>State<select className="block w-full rounded border p-3" value={propertyState} onChange={e=>setPropertyState(e.target.value)}><option>MO</option><option>KS</option></select></label>
        <label>Maximum price ($)<input className="block w-full rounded border p-3" type="number" min="1" max="100000000" value={budgetMax} onChange={e=>setBudgetMax(e.target.value)}/></label>
        <label>Minimum bedrooms<input className="block w-full rounded border p-3" type="number" min="0" max="30" value={minBeds} onChange={e=>setMinBeds(e.target.value)}/></label>
      </fieldset>}
      <label className="flex gap-3"><input type="checkbox" checked={emailUpdates} disabled={!email.trim()} onChange={e=>setEmailUpdates(e.target.checked)}/><span>{CONSENT_TEXT} Confirm through the email we send you.</span></label>
      <HeardAbout value={reported} onChange={setReported} />

      {status === "error" && (
        <p className="housing-warning px-3.5 py-2.5 text-sm">
          {errorMsg}
        </p>
      )}

      <button
        type="submit"
        disabled={status === "submitting"}
        className="housing-primary"
      >
        {status === "submitting" ? "Sending…" : "Ask Jared"}
      </button>
      <p className="text-center text-xs opacity-50">
        Free, no obligation. Answered by a licensed local agent — not a call center.
      </p>
    </form>
  );
}
