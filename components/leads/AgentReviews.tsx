"use client";
import { useEffect, useState } from "react";
import RosterImport from "./RosterImport";
type Review = {
    userId: string;
    revision: number;
    legalName: string;
    agentEmail: string;
    licenseState: string;
    licenseNumber: string;
    status: string;
    registryEvidence: unknown;
    notes:string;
    approvalMethod:string;
    verificationSource:string;
};
async function readReviews():Promise<Review[]> { const r=await fetch("/api/hq/tagent-reviews"); if(!r.ok)throw new Error("Unable to load reviews"); return r.json(); }
export default function AgentReviews() { const [rows, setRows] = useState<Review[]>([]), [message, setMessage] = useState(""); const load=()=>readReviews().then(setRows); useEffect(() => { readReviews().then(setRows).catch(e => setMessage(e.message)); }, []); return <main className="mx-auto max-w-4xl p-6 space-y-6"><h1 className="text-2xl">T-Agent identity and Heartland reviews</h1><p role="status">{message}</p><RosterImport/><button onClick={()=>void load().catch(e=>setMessage(e.message))}>Refresh reviews</button>{rows.map(row => <form key={`${row.userId}:${row.revision}`} className="border rounded p-4 space-y-3" onSubmit={async (e) => { e.preventDefault(); const f = new FormData(e.currentTarget); const r = await fetch("/api/hq/tagent-reviews", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId: row.userId, revision: row.revision, status: f.get("status"), notes: f.get("notes"), ...Object.fromEntries(["identityConfirmed", "emailConfirmed", "licenseConfirmed", "heartlandConfirmed"].map(k => [k, f.get(k) === "on"])) }) }); if (!r.ok) {
    setMessage((await r.json()).error);
    return;
} setMessage("Review recorded"); await load(); }}><h2>{row.legalName} — {row.status}</h2><p>Method: {row.approvalMethod} · Source: {row.verificationSource} · {row.notes}</p><p>{row.agentEmail} · {row.licenseState} {row.licenseNumber}</p><pre className="whitespace-pre-wrap">{JSON.stringify(row.registryEvidence, null, 2)}</pre>{[["identityConfirmed", "I verified this person owns this identity"], ["emailConfirmed", "I verified ownership of the agent email"], ["licenseConfirmed", "I verified the active license belongs to this person"], ["heartlandConfirmed", "I verified current Heartland membership"]].map(([name, label]) => <label className="block" key={name}><input type="checkbox" name={name}/>{label}</label>)}<textarea name="notes" required placeholder="Evidence and review notes" aria-label="Evidence and review notes" className="block w-full rounded border bg-white text-slate-900 p-2"/><select name="status" aria-label="Review decision" className="rounded border bg-white text-slate-900 p-2"><option value="approved">Approve</option><option value="rejected">Reject</option><option value="revoked">Revoke</option></select><button className="ml-3 rounded border px-3 py-2">Save decision</button></form>)}</main>; }
