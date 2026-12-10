"use client";
import { useCallback, useEffect, useState } from "react";

type State = { paused: boolean; revision: number; confirmed: boolean; connected: boolean; status: string; requestedAt: string; acknowledgedAt: string | null; lastSeenAt: string | null };

export default function MlsGridStop() {
  const [state, setState] = useState<State | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/mls-grid", { cache: "no-store" });
      if (!response.ok) throw new Error("Unable to verify the MLS stop status.");
      const next: State = await response.json();
      setState(previous => previous && previous.revision > next.revision ? previous : next); setError("");
    } catch { setState(null); setError("Status unavailable. Do not assume MLS requests have stopped."); }
  }, []);
  useEffect(() => { void refresh(); const timer = setInterval(refresh, 3000); return () => clearInterval(timer); }, [refresh]);
  async function stop() {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/admin/mls-grid", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "stop" }) });
      if (!response.ok) throw new Error("Stop could not be saved. Try again.");
      setState(await response.json());
    } catch { setError("Stop could not be confirmed. Try again; do not assume it succeeded."); }
    finally { setBusy(false); }
  }
  const label = !state ? "Status unavailable" : state.confirmed ? "Locked · Spark confirmed stopped" : state.paused ? "Locked on website · waiting for Spark" : "MLS access enabled";
  return <section aria-labelledby="mls-stop-heading" className="rounded-2xl border border-red-400/35 bg-red-950/20 p-5 sm:p-6">
    <div className="flex flex-wrap items-start justify-between gap-5">
      <div className="max-w-2xl">
        <h2 id="mls-stop-heading" className="text-lg font-semibold text-white">MLS Grid emergency stop</h2>
        <p className="mt-2 text-sm text-white/70">Stop MLS Grid requests across Tolley and disable scheduled MLS jobs. The lock stays on until deliberately restored, even if the provider reinstates access.</p>
      </div>
      <button type="button" onClick={stop} disabled={busy} className="min-h-12 rounded-xl border border-red-300/60 bg-red-600 px-6 py-3 text-sm font-bold text-white hover:bg-red-500 disabled:opacity-60">{busy ? "Stopping…" : "Stop MLS Grid"}</button>
    </div>
    <div role="status" aria-live="polite" className="mt-4 text-sm">
      <p className={state?.confirmed ? "font-semibold text-emerald-300" : "font-semibold text-amber-200"}>{label}</p>
      {state?.paused && !state.confirmed && <p className="mt-1 text-white/60">{state.connected ? "Spark is applying the stop. Confirmation should arrive within a few seconds." : "Spark has not checked in recently. The website lock is saved; the local stop is not yet confirmed."}</p>}
      {state?.confirmed && <p className="mt-1 text-white/60">MLS jobs are stopped, timers are disabled, and the local lock is active.</p>}
      {state?.acknowledgedAt && <p className="mt-1 text-xs text-white/45">Last confirmed {new Date(state.acknowledgedAt).toLocaleString()}</p>}
    </div>
    {error && <p role="alert" className="mt-3 text-sm text-red-200">{error}</p>}
  </section>;
}
