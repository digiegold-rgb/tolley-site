"use client";
import { useCallback, useEffect, useState } from "react";

type State = { paused: boolean; revision: number; confirmed: boolean; connected: boolean; canStart: boolean; reason: string; status: string; requestedAt: string; acknowledgedAt: string | null; lastSeenAt: string | null };

export default function MlsGridStop() {
  const [state, setState] = useState<State | null>(null);
  const [busy, setBusy] = useState<"start" | "stop" | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [restored, setRestored] = useState(false);
  const [confirmationRevision, setConfirmationRevision] = useState<number | null>(null);
  const [error, setError] = useState("");
  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/mls-grid", { cache: "no-store" });
      if (!response.ok) throw new Error("Unable to verify the MLS stop status.");
      const next: State = await response.json();
      setState(previous => previous && previous.revision > next.revision ? previous : next);
    } catch { setState(null); }
  }, []);
  useEffect(() => { void refresh(); const timer = setInterval(refresh, 3000); return () => clearInterval(timer); }, [refresh]);
  async function command(action: "start" | "stop") {
    if (action === "start" && (!restored || !state?.canStart || confirmationRevision !== state.revision)) return;
    setBusy(action); setError(""); setConfirming(false); setRestored(false);
    try {
      const response = await fetch("/api/admin/mls-grid", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action === "stop" ? { action } : { action, providerRestored: true, expectedRevision: confirmationRevision }) });
      const next = await response.json();
      if (!response.ok) throw new Error(next.error || "Command could not be saved. Try again.");
      setState(previous => previous && previous.revision > next.revision ? previous : next);
    } catch (error) { setError(error instanceof Error ? error.message : "Command could not be confirmed. Check status before trying again."); }
    finally { setBusy(null); }
  }
  const label = !state ? "Status unavailable" : state.paused
    ? state.confirmed ? "Locked · Spark confirmed stopped" : "Locked on website · waiting for Spark"
    : state.confirmed ? "Running · Spark confirmed" : state.status === "waiting" ? "Paused · reconnecting automatically" : "Starting · waiting for a successful MLS sync";
  return <section aria-labelledby="mls-stop-heading" className="rounded-2xl border border-red-400/35 bg-red-950/20 p-5 sm:p-6">
    <div className="flex flex-wrap items-start justify-between gap-5">
      <div className="max-w-2xl">
        <h2 id="mls-stop-heading" className="text-lg font-semibold text-white">MLS Grid controls</h2>
        <p className="mt-2 text-sm text-white/70">Stop locks MLS access and disables its jobs. Start restores the feed after a successful sync. Temporary control-connection failures pause requests and recover automatically.</p>
      </div>
      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={() => { setConfirming(true); setRestored(false); setConfirmationRevision(state?.revision ?? null); }} disabled={Boolean(busy) || !state?.canStart}
          className="min-h-12 rounded-xl border border-emerald-300/60 bg-emerald-700 px-5 py-3 text-sm font-bold text-white hover:bg-emerald-600 disabled:opacity-40">Start MLS Grid</button>
        <button type="button" onClick={() => command("stop")} disabled={busy === "stop"}
          className="min-h-12 rounded-xl border border-red-300/60 bg-red-600 px-5 py-3 text-sm font-bold text-white hover:bg-red-500 disabled:opacity-60">{busy === "stop" ? "Stopping…" : "Stop MLS Grid"}</button>
      </div>
    </div>
    {confirming && <div role="dialog" aria-labelledby="mls-start-confirmation" className="mt-5 rounded-xl border border-emerald-300/30 bg-black/30 p-4">
      <h3 id="mls-start-confirmation" className="font-semibold text-white">Start MLS Grid after access is restored</h3>
      <p className="mt-2 text-sm text-white/70">This will contact MLS Grid. One rate-limited sync must succeed before schedules resume. A rejected or failed start locks access again. Legacy listing-video jobs stay paused.</p>
      <label className="mt-4 flex items-start gap-3 text-sm text-white"><input type="checkbox" checked={restored} onChange={event => setRestored(event.target.checked)} className="mt-1 size-4 shrink-0" />MLS Grid has restored API access, and I authorize restarting the feed.</label>
      <div className="mt-4 flex flex-wrap gap-3">
        <button type="button" onClick={() => command("start")} disabled={!restored || !state?.canStart || confirmationRevision !== state.revision || Boolean(busy)} className="rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white disabled:opacity-40">Confirm start</button>
        <button type="button" onClick={() => setConfirming(false)} className="rounded-lg border border-white/20 px-4 py-2 text-white/80">Cancel</button>
      </div>
      {state && confirmationRevision !== state.revision && <p className="mt-3 text-sm text-amber-200">The lock changed. Cancel and review the current status before starting.</p>}
    </div>}
    <div role="status" aria-live="polite" className="mt-4 text-sm">
      <p className={state?.confirmed ? "font-semibold text-emerald-300" : "font-semibold text-amber-200"}>{label}</p>
      {!state && <p className="mt-1 text-white/60">Cannot verify the controller. Start is unavailable; you can still request Stop.</p>}
      {state?.paused && !state.confirmed && <p className="mt-1 text-white/60">{state.connected ? "Spark has not yet confirmed all jobs stopped." : "Spark has not checked in recently. The website lock is saved; the local stop is not confirmed."}</p>}
      {state?.paused && state.confirmed && <p className="mt-1 text-white/60">The local lock is active and MLS timers are disabled. Only start after provider access is restored.</p>}
      {state && !state.paused && !state.confirmed && <p className="mt-1 text-white/60">{state.status === "waiting" ? "Waiting for a healthy control connection. Requests stay blocked while it is unavailable; recovery retries automatically with a 30-second cooldown. Stop remains available." : "Checking the sync before enabling regular updates. Stop remains available."}</p>}
      {state && !state.paused && state.confirmed && <p className="mt-1 text-white/60">MLS updates and investor research are scheduled. Listing-video jobs and legacy syncs remain disabled.</p>}
      {state?.paused && state.reason === "Spark safety hold" && <p className="mt-2 text-amber-200">A safety check stopped MLS access. Review the controller failure before restarting; this message alone does not mean MLS Grid revoked access.</p>}
      {state?.acknowledgedAt && <p className="mt-1 text-xs text-white/45">Last confirmed {new Date(state.acknowledgedAt).toLocaleString()}</p>}
    </div>
    {error && <p role="alert" className="mt-3 text-sm text-red-200">{error}</p>}
  </section>;
}
